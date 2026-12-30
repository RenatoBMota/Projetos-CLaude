"""
scheduler.py — Envio agendado de relatórios via APScheduler.
Corpo do e-mail: KPIs, rankings visuais e gráficos CSS.
Tabela completa como planilha Excel em anexo.
"""
import io
import smtplib
import logging
from collections import defaultdict
from email.mime.multipart import MIMEMultipart
from email.mime.text import MIMEText
from email.mime.application import MIMEApplication
from datetime import datetime

logger = logging.getLogger(__name__)
_scheduler = None


# ── Formatação ────────────────────────────────────────────────────────────────

def _money(val):
    try:
        v = float(val or 0)
    except (TypeError, ValueError):
        v = 0.0
    formatted = f'{v:,.2f}'.replace(',', 'X').replace('.', ',').replace('X', '.')
    return f'R$\u00a0{formatted}'


# ── SMTP ──────────────────────────────────────────────────────────────────────

def _smtp_connect(cfg):
    host     = cfg.get('smtp_host', '').strip()
    port     = int(cfg.get('smtp_port', 587) or 587)
    user     = cfg.get('smtp_user', '').strip()
    password = cfg.get('smtp_password', '').strip()
    use_tls  = cfg.get('smtp_tls', '1') == '1'
    if use_tls:
        server = smtplib.SMTP(host, port, timeout=15)
        server.ehlo()
        server.starttls()
    else:
        server = smtplib.SMTP_SSL(host, port, timeout=15)
    if password:
        server.login(user, password)
    return server, user


def _enviar_email(cfg, destinatarios, assunto, corpo_html,
                  excel_bytes=None, excel_nome=None):
    if not destinatarios:
        return
    try:
        server, remetente = _smtp_connect(cfg)
        for dest_email, _ in destinatarios:
            root = MIMEMultipart('mixed')
            root['Subject'] = assunto
            root['From']    = f'WMS RMA <{remetente}>'
            root['To']      = dest_email
            alt = MIMEMultipart('alternative')
            alt.attach(MIMEText(corpo_html, 'html', 'utf-8'))
            root.attach(alt)
            if excel_bytes and excel_nome:
                anexo = MIMEApplication(
                    excel_bytes,
                    _subtype='vnd.openxmlformats-officedocument.spreadsheetml.sheet',
                )
                anexo.add_header('Content-Disposition', 'attachment', filename=excel_nome)
                root.attach(anexo)
            server.sendmail(remetente, [dest_email], root.as_string())
        server.quit()
        logger.info('E-mail "%s" enviado para %d destinatário(s).', assunto, len(destinatarios))
    except Exception as exc:
        logger.error('Erro ao enviar e-mail "%s": %s', assunto, exc)


# ── Componentes HTML ──────────────────────────────────────────────────────────

def _email(titulo, subtitulo, corpo):
    agora = datetime.now().strftime('%d/%m/%Y %H:%M')
    return f"""<!DOCTYPE html>
<html><head><meta charset="utf-8"></head>
<body style="margin:0;padding:0;background:#f1f5f9;font-family:Arial,Helvetica,sans-serif;">
<table width="100%" cellpadding="0" cellspacing="0" style="background:#f1f5f9;padding:24px 0;">
<tr><td align="center">
<table width="650" cellpadding="0" cellspacing="0" style="max-width:650px;width:100%;">

  <!-- Header -->
  <tr><td style="background:#1e40af;border-radius:8px 8px 0 0;padding:22px 28px;">
    <table width="100%" cellpadding="0" cellspacing="0"><tr>
      <td>
        <div style="font-size:10px;color:#93c5fd;text-transform:uppercase;letter-spacing:1.5px;margin-bottom:5px;">WMS RMA Enterprise</div>
        <div style="font-size:21px;font-weight:bold;color:#fff;">{titulo}</div>
        <div style="font-size:12px;color:#bfdbfe;margin-top:3px;">{subtitulo}</div>
      </td>
      <td align="right" valign="top" style="font-size:11px;color:#93c5fd;white-space:nowrap;">{agora}</td>
    </tr></table>
  </td></tr>

  <!-- Body -->
  <tr><td style="background:#fff;padding:26px 28px;border-left:1px solid #e2e8f0;border-right:1px solid #e2e8f0;">
    {corpo}
  </td></tr>

  <!-- Footer -->
  <tr><td style="background:#f8fafc;border:1px solid #e2e8f0;border-top:none;border-radius:0 0 8px 8px;padding:12px 28px;">
    <table width="100%" cellpadding="0" cellspacing="0"><tr>
      <td style="font-size:11px;color:#94a3b8;">Relatório gerado automaticamente · WMS RMA Enterprise</td>
      <td align="right" style="font-size:11px;color:#94a3b8;">📎 Planilha completa em anexo</td>
    </tr></table>
  </td></tr>

</table>
</td></tr></table>
</body></html>"""


def _kpis(tiles):
    """tiles = [{'valor','label','sub','cor'}]  cor: blue|red|green|yellow"""
    paleta = {
        'blue':   ('#1e40af', '#eff6ff', '#bfdbfe'),
        'red':    ('#dc2626', '#fef2f2', '#fecaca'),
        'green':  ('#16a34a', '#f0fdf4', '#bbf7d0'),
        'yellow': ('#d97706', '#fffbeb', '#fde68a'),
    }
    cols = ''
    w = 100 // len(tiles)
    for t in tiles:
        fg, bg, border = paleta.get(t.get('cor', 'blue'), paleta['blue'])
        sub = (f'<div style="font-size:10px;color:#64748b;margin-top:2px;">'
               f'{t["sub"]}</div>') if t.get('sub') else ''
        cols += f"""
        <td width="{w}%" style="padding:4px;">
          <table width="100%" cellpadding="0" cellspacing="0"
                 style="background:{bg};border:1px solid {border};border-radius:8px;">
            <tr><td style="padding:14px 10px;text-align:center;">
              <div style="font-size:26px;font-weight:bold;color:{fg};
                          font-variant-numeric:tabular-nums;line-height:1.1;">{t['valor']}</div>
              <div style="font-size:10px;color:#64748b;margin-top:5px;
                          text-transform:uppercase;letter-spacing:.5px;">{t['label']}</div>
              {sub}
            </td></tr>
          </table>
        </td>"""
    return (f'<table width="100%" cellpadding="0" cellspacing="0" '
            f'style="margin-bottom:22px;"><tr>{cols}</tr></table>')


def _secao(texto):
    return (f'<div style="font-size:13px;font-weight:bold;color:#1e3a8a;'
            f'border-left:3px solid #3b82f6;padding-left:10px;'
            f'margin:20px 0 10px;">{texto}</div>')


def _ranking(itens, titulo, col_num='Qtd', cor='#1e40af'):
    """itens = [(label, num, money_str), ...]"""
    if not itens:
        return ''
    max_n = max(i[1] for i in itens) or 1
    rows = ''
    for idx, (label, num, dinheiro) in enumerate(itens):
        pct    = max(3, int(num / max_n * 100))
        pct_em = 100 - pct
        bg     = '#f8faff' if idx % 2 == 0 else '#fff'
        rows += f"""
        <tr style="background:{bg};">
          <td style="padding:8px 10px;font-size:12px;color:#374151;width:38%;">
            <span style="color:#94a3b8;margin-right:4px;">{idx+1}.</span>{label[:28]}
          </td>
          <td style="padding:6px 4px;width:30%;">
            <table width="100%" cellpadding="0" cellspacing="0" style="border-radius:3px;overflow:hidden;"><tr>
              <td style="background:{cor};height:11px;width:{pct}%;"></td>
              <td style="background:#e2e8f0;height:11px;width:{pct_em}%;"></td>
            </tr></table>
          </td>
          <td style="padding:8px 4px;text-align:right;font-size:12px;
                     font-weight:bold;color:#374151;width:10%;">{num}</td>
          <td style="padding:8px 10px;text-align:right;font-size:12px;
                     font-weight:bold;color:{cor};white-space:nowrap;">{dinheiro}</td>
        </tr>"""
    return f"""
{_secao(titulo)}
<table width="100%" cellpadding="0" cellspacing="0"
       style="border-collapse:collapse;border-radius:6px;overflow:hidden;margin-bottom:16px;">
  <tr style="background:#1e40af;">
    <th style="padding:8px 10px;text-align:left;font-size:11px;color:#fff;">Ranking</th>
    <th style="padding:8px;text-align:left;font-size:11px;color:#fff;">&nbsp;</th>
    <th style="padding:8px 4px;text-align:right;font-size:11px;color:#fff;">{col_num}</th>
    <th style="padding:8px 10px;text-align:right;font-size:11px;color:#fff;">Valor</th>
  </tr>
  {rows}
</table>"""


def _aging_visual(faixas_dados, total):
    """faixas_dados = [(label, qtd, valor), ...]"""
    cores = ['#1e40af', '#2563eb', '#f59e0b', '#dc2626', '#7f1d1d']
    rows = ''
    max_q = max((f[1] for f in faixas_dados), default=1) or 1
    for idx, (label, qtd, valor) in enumerate(faixas_dados):
        pct_barra = max(2, int(qtd / max_q * 100))
        pct_total = round(qtd / total * 100) if total else 0
        cor       = cores[min(idx, len(cores) - 1)]
        bg        = '#f8faff' if idx % 2 == 0 else '#fff'
        rows += f"""
        <tr style="background:{bg};">
          <td style="padding:8px 10px;font-size:12px;font-weight:bold;
                     color:{cor};width:16%;">{label}</td>
          <td style="padding:6px 4px;width:38%;">
            <table width="100%" cellpadding="0" cellspacing="0"><tr>
              <td style="background:{cor};height:12px;width:{pct_barra}%;border-radius:2px;"></td>
              <td style="background:#e2e8f0;height:12px;"></td>
            </tr></table>
          </td>
          <td style="padding:8px 4px;text-align:center;font-size:12px;
                     font-weight:bold;color:#374151;width:10%;">{qtd}</td>
          <td style="padding:8px 4px;text-align:center;font-size:11px;
                     color:#64748b;width:10%;">{pct_total}%</td>
          <td style="padding:8px 10px;text-align:right;font-size:12px;
                     font-weight:bold;color:{cor};white-space:nowrap;">{_money(valor)}</td>
        </tr>"""
    return f"""
{_secao('Distribuição por Faixa de Aging')}
<table width="100%" cellpadding="0" cellspacing="0"
       style="border-collapse:collapse;border-radius:6px;overflow:hidden;margin-bottom:16px;">
  <tr style="background:#1e40af;">
    <th style="padding:8px 10px;text-align:left;font-size:11px;color:#fff;">Faixa</th>
    <th style="padding:8px;text-align:left;font-size:11px;color:#fff;">&nbsp;</th>
    <th style="padding:8px 4px;text-align:center;font-size:11px;color:#fff;">Qtd</th>
    <th style="padding:8px 4px;text-align:center;font-size:11px;color:#fff;">% Total</th>
    <th style="padding:8px 10px;text-align:right;font-size:11px;color:#fff;">Valor em R$</th>
  </tr>
  {rows}
</table>"""


def _aviso_sem_dados():
    return """<table width="100%" cellpadding="0" cellspacing="0">
<tr><td style="background:#f0fdf4;border:1px solid #bbf7d0;border-radius:6px;
               padding:16px;text-align:center;color:#16a34a;font-size:13px;">
  Nenhum registro encontrado para este relatório no momento.
</td></tr></table>"""


# ── Excel ─────────────────────────────────────────────────────────────────────

def _excel(colunas, linhas, aba='Dados'):
    import openpyxl
    from openpyxl.styles import PatternFill, Font, Alignment

    wb = openpyxl.Workbook()
    ws = wb.active
    ws.title = aba

    fill_h = PatternFill('solid', fgColor='1E40AF')
    font_h = Font(bold=True, color='FFFFFF', size=10)
    for ci, col in enumerate(colunas, 1):
        c = ws.cell(row=1, column=ci, value=col)
        c.fill, c.font = fill_h, font_h
        c.alignment = Alignment(horizontal='center', vertical='center')

    for ri, linha in enumerate(linhas, 2):
        fill_r = PatternFill('solid', fgColor='EFF6FF' if ri % 2 == 0 else 'FFFFFF')
        for ci, val in enumerate(linha, 1):
            c = ws.cell(row=ri, column=ci, value=val)
            c.fill = fill_r
            c.alignment = Alignment(vertical='center')

    for col in ws.columns:
        max_len = max((len(str(cell.value or '')) for cell in col), default=10)
        ws.column_dimensions[col[0].column_letter].width = min(max_len + 4, 55)

    buf = io.BytesIO()
    wb.save(buf)
    buf.seek(0)
    return buf.read()


def _excel_multi(abas):
    """abas = [(nome_aba, colunas, linhas), ...]"""
    import openpyxl
    from openpyxl.styles import PatternFill, Font, Alignment

    wb = openpyxl.Workbook()
    wb.remove(wb.active)

    for aba, colunas, linhas in abas:
        ws = wb.create_sheet(aba)
        fill_h = PatternFill('solid', fgColor='1E40AF')
        font_h = Font(bold=True, color='FFFFFF', size=10)
        for ci, col in enumerate(colunas, 1):
            c = ws.cell(row=1, column=ci, value=col)
            c.fill, c.font = fill_h, font_h
            c.alignment = Alignment(horizontal='center', vertical='center')
        for ri, linha in enumerate(linhas, 2):
            fill_r = PatternFill('solid', fgColor='EFF6FF' if ri % 2 == 0 else 'FFFFFF')
            for ci, val in enumerate(linha, 1):
                c = ws.cell(row=ri, column=ci, value=val)
                c.fill = fill_r
        for col in ws.columns:
            max_len = max((len(str(cell.value or '')) for cell in col), default=10)
            ws.column_dimensions[col[0].column_letter].width = min(max_len + 4, 55)

    buf = io.BytesIO()
    wb.save(buf)
    buf.seek(0)
    return buf.read()


# ── Relatórios ────────────────────────────────────────────────────────────────

def relatorio_atraso(app):
    with app.app_context():
        from app.models import RMA, EstadoRMA, EmailAlerta, Configuracao
        cfg  = Configuracao.get_all_dict()
        dest = [(e.email, e.nome) for e in EmailAlerta.query.filter_by(ativo=True).all()
                if e.tem_relatorio('atraso')]

        abertos = RMA.query.filter(
            RMA.estado.notin_([EstadoRMA.FINALIZADO, EstadoRMA.CANCELADO])
        ).all()
        rmas = sorted([r for r in abertos if r.em_atraso],
                      key=lambda r: r.dias_em_aberto, reverse=True)

        total      = len(rmas)
        valor_risk = sum(float(r.valor_total or 0) for r in rmas)
        dias_medio = round(sum(r.dias_em_aberto for r in rmas) / total) if total else 0

        # Ranking por fornecedor
        por_forn = defaultdict(lambda: {'qtd': 0, 'valor': 0.0})
        for r in rmas:
            nome = r.fornecedor.nome if r.fornecedor else 'N/D'
            por_forn[nome]['qtd']   += 1
            por_forn[nome]['valor'] += float(r.valor_total or 0)
        rank_forn = sorted(por_forn.items(), key=lambda x: x[1]['qtd'], reverse=True)[:7]
        lider = rank_forn[0][0][:18] if rank_forn else '—'

        corpo = ''
        corpo += _kpis([
            {'valor': total,          'label': 'RMAs em Atraso',   'cor': 'red'},
            {'valor': _money(valor_risk), 'label': 'Valor em Risco',  'cor': 'red'},
            {'valor': f'{dias_medio}d',   'label': 'Dias Médio',      'cor': 'yellow'},
            {'valor': lider,          'label': 'Forn. Líder em Atraso', 'cor': 'blue'},
        ])

        if rank_forn:
            itens = [(nome, v['qtd'], _money(v['valor'])) for nome, v in rank_forn]
            corpo += _ranking(itens, 'Fornecedores com Mais Atrasos', 'RMAs', '#dc2626')

        # Excel completo
        cols_xl = ['Número', 'Estado', 'Fornecedor', 'Descrição', 'Nº Série',
                   'Dias em Aberto', 'SLA (dias)', 'Valor Total', 'Recebido Em', 'Endereço']
        linhas_xl = []
        for r in rmas:
            linhas_xl.append([
                r.numero,
                r.estado_label,
                r.fornecedor.nome if r.fornecedor else '',
                r.produto.descricao if r.produto else '',
                r.numero_serie or '',
                r.dias_em_aberto,
                r.sla_prazo if hasattr(r, 'sla_prazo') else '',
                float(r.valor_total or 0),
                r.recebido_em.strftime('%d/%m/%Y') if r.recebido_em else '',
                r.apt_ref.endereco if getattr(r, 'apt_ref', None) else '',
            ])
        xl = _excel(cols_xl, linhas_xl, 'RMAs em Atraso')
        data = datetime.now().strftime('%Y%m%d')

        assunto = (f'[WMS RMA] ⚠ {total} RMAs em Atraso — {_money(valor_risk)} em risco'
                   if total else '[WMS RMA] RMAs em Atraso — Nenhum atraso!')
        if not total:
            corpo += _aviso_sem_dados()
        _enviar_email(cfg, dest, assunto,
                      _email(f'⚠ RMAs em Atraso', f'{total} registros · SLA vencido', corpo),
                      xl, f'rmas_atraso_{data}.xlsx')


def relatorio_aging(app):
    with app.app_context():
        from app.models import RMA, EstadoRMA, EmailAlerta, Configuracao
        cfg  = Configuracao.get_all_dict()
        dest = [(e.email, e.nome) for e in EmailAlerta.query.filter_by(ativo=True).all()
                if e.tem_relatorio('aging')]

        rmas = RMA.query.filter(
            RMA.estado.notin_([EstadoRMA.FINALIZADO, EstadoRMA.CANCELADO])
        ).all()

        total       = len(rmas)
        valor_total = sum(float(r.valor_total or 0) for r in rmas)
        criticos    = sum(1 for r in rmas if r.dias_em_aberto > 60)
        dias_medio  = round(sum(r.dias_em_aberto for r in rmas) / total) if total else 0

        FAIXAS = [('0–7d', 0, 7), ('8–15d', 8, 15), ('16–30d', 16, 30),
                  ('31–60d', 31, 60), ('60+d', 61, 9999)]
        faixas_dados = []
        for label, ini, fim in FAIXAS:
            subset = [r for r in rmas if ini <= r.dias_em_aberto <= fim]
            faixas_dados.append((label, len(subset), sum(float(r.valor_total or 0) for r in subset)))

        corpo  = _kpis([
            {'valor': total,              'label': 'Em Aberto',       'cor': 'blue'},
            {'valor': _money(valor_total),'label': 'Valor em Carteira','cor': 'blue'},
            {'valor': criticos,           'label': 'Críticos (60+ dias)','cor': 'red'},
            {'valor': f'{dias_medio}d',   'label': 'Idade Média',     'cor': 'yellow'},
        ])

        if rmas:
            corpo += _aging_visual(faixas_dados, total or 1)

            # Ranking por fornecedor
            por_forn = defaultdict(lambda: {'qtd': 0, 'valor': 0.0})
            for r in rmas:
                nome = r.fornecedor.nome if r.fornecedor else 'N/D'
                por_forn[nome]['qtd']   += 1
                por_forn[nome]['valor'] += float(r.valor_total or 0)
            rank = sorted(por_forn.items(), key=lambda x: x[1]['valor'], reverse=True)[:6]
            if rank:
                itens = [(n, v['qtd'], _money(v['valor'])) for n, v in rank]
                corpo += _ranking(itens, 'Top Fornecedores por Valor em Carteira', 'RMAs')
        else:
            corpo += _aviso_sem_dados()

        # Excel
        rmas_ord = sorted(rmas, key=lambda r: r.dias_em_aberto, reverse=True)
        cols_xl  = ['Número', 'Estado', 'Fornecedor', 'Descrição', 'Dias em Aberto',
                    'Faixa', 'Valor Total', 'Recebido Em', 'Endereço']
        def faixa_label(d):
            for label, ini, fim in FAIXAS:
                if ini <= d <= fim:
                    return label
            return '60+d'
        linhas_xl = [[
            r.numero, r.estado_label,
            r.fornecedor.nome if r.fornecedor else '',
            r.produto.descricao if r.produto else '',
            r.dias_em_aberto,
            faixa_label(r.dias_em_aberto),
            float(r.valor_total or 0),
            r.recebido_em.strftime('%d/%m/%Y') if r.recebido_em else '',
            r.apt_ref.endereco if getattr(r, 'apt_ref', None) else '',
        ] for r in rmas_ord]
        xl   = _excel(cols_xl, linhas_xl, 'Aging')
        data = datetime.now().strftime('%Y%m%d')

        _enviar_email(
            cfg, dest,
            f'[WMS RMA] Aging — {total} RMAs em Aberto — {_money(valor_total)} em carteira',
            _email('Relatório de Aging', f'{total} RMAs em aberto · {_money(valor_total)} em carteira', corpo),
            xl, f'aging_{data}.xlsx',
        )


def relatorio_diario(app):
    with app.app_context():
        from app.models import RMA, EstadoRMA, EmailAlerta, Configuracao
        cfg  = Configuracao.get_all_dict()
        dest = [(e.email, e.nome) for e in EmailAlerta.query.filter_by(ativo=True).all()
                if e.tem_relatorio('diario')]

        hoje  = datetime.now().date()
        todos = RMA.query.all()

        abertos    = [r for r in todos if r.estado not in (EstadoRMA.FINALIZADO, EstadoRMA.CANCELADO)]
        atrasados  = [r for r in abertos if r.em_atraso]
        rec_hoje   = [r for r in todos if r.recebido_em and r.recebido_em.date() == hoje]
        fin_hoje   = [r for r in todos if r.finalizado_em and r.finalizado_em.date() == hoje]

        val_abertos   = sum(float(r.valor_total or 0) for r in abertos)
        val_atrasados = sum(float(r.valor_total or 0) for r in atrasados)
        val_rec       = sum(float(r.valor_total or 0) for r in rec_hoje)
        val_fin       = sum(float(r.valor_total or 0) for r in fin_hoje)

        corpo  = _kpis([
            {'valor': len(abertos),   'label': 'Em Aberto',
             'sub': _money(val_abertos),    'cor': 'blue'},
            {'valor': len(atrasados), 'label': 'Em Atraso',
             'sub': _money(val_atrasados),  'cor': 'red'},
            {'valor': len(rec_hoje),  'label': 'Recebidos Hoje',
             'sub': _money(val_rec),        'cor': 'yellow'},
            {'valor': len(fin_hoje),  'label': 'Finalizados Hoje',
             'sub': _money(val_fin),        'cor': 'green'},
        ])

        # Ranking fornecedores por atraso
        if atrasados:
            por_forn = defaultdict(lambda: {'qtd': 0, 'valor': 0.0})
            for r in atrasados:
                nome = r.fornecedor.nome if r.fornecedor else 'N/D'
                por_forn[nome]['qtd']   += 1
                por_forn[nome]['valor'] += float(r.valor_total or 0)
            rank = sorted(por_forn.items(), key=lambda x: x[1]['qtd'], reverse=True)[:6]
            itens = [(n, v['qtd'], _money(v['valor'])) for n, v in rank]
            corpo += _ranking(itens, 'Fornecedores com Mais Atrasos Hoje', 'RMAs', '#dc2626')

        # Excel multi-aba
        def _linha_rma(r):
            return [
                r.numero, r.estado_label,
                r.fornecedor.nome if r.fornecedor else '',
                r.produto.descricao if r.produto else '',
                r.numero_serie or '',
                float(r.valor_total or 0),
                r.recebido_em.strftime('%d/%m/%Y %H:%M') if r.recebido_em else '',
                r.finalizado_em.strftime('%d/%m/%Y %H:%M') if r.finalizado_em else '',
            ]
        cols = ['Número', 'Estado', 'Fornecedor', 'Descrição', 'Nº Série',
                'Valor Total', 'Recebido Em', 'Finalizado Em']
        xl = _excel_multi([
            ('Recebidos Hoje', cols, [_linha_rma(r) for r in rec_hoje]),
            ('Finalizados Hoje', cols, [_linha_rma(r) for r in fin_hoje]),
            ('Em Atraso', cols, [_linha_rma(r) for r in atrasados]),
        ])
        data = hoje.strftime('%Y%m%d')

        _enviar_email(
            cfg, dest,
            f'[WMS RMA] Resumo {hoje.strftime("%d/%m")} — {len(abertos)} abertos · {_money(val_abertos)}',
            _email(f'Resumo Diário', hoje.strftime('%A, %d de %B de %Y'), corpo),
            xl, f'resumo_diario_{data}.xlsx',
        )


def relatorio_fornecedor(app):
    with app.app_context():
        from app.models import RMA, EstadoRMA, EmailAlerta, Configuracao, Fornecedor
        from app.extensions import db
        from sqlalchemy import func
        cfg  = Configuracao.get_all_dict()
        dest = [(e.email, e.nome) for e in EmailAlerta.query.filter_by(ativo=True).all()
                if e.tem_relatorio('fornecedor')]

        # Agrega por fornecedor (apenas RMAs em aberto)
        # valor_total é @property = valor_produto * quantidade; usamos a expressão SQL equivalente
        expr_valor = func.coalesce(
            func.sum(db.cast(RMA.valor_produto, db.Float) * db.cast(RMA.quantidade, db.Float)), 0
        )
        dados = db.session.query(
            Fornecedor.id,
            Fornecedor.nome,
            func.count(RMA.id).label('qtd'),
            expr_valor.label('valor'),
        ).join(Fornecedor, RMA.fornecedor_id == Fornecedor.id)\
         .filter(RMA.estado.notin_([EstadoRMA.FINALIZADO, EstadoRMA.CANCELADO]))\
         .group_by(Fornecedor.id)\
         .order_by(db.desc('qtd'))\
         .all()

        # Atrasados por fornecedor (via Python, pois em_atraso é propriedade)
        abertos = RMA.query.filter(
            RMA.estado.notin_([EstadoRMA.FINALIZADO, EstadoRMA.CANCELADO])
        ).all()
        atraso_por_forn = defaultdict(int)
        for r in abertos:
            if r.em_atraso and r.fornecedor_id:
                atraso_por_forn[r.fornecedor_id] += 1

        total_forn  = len(dados)
        total_rmas  = sum(d.qtd for d in dados)
        total_valor = sum(d.valor for d in dados)
        total_atr   = sum(atraso_por_forn.values())
        lider       = dados[0].nome[:18] if dados else '—'

        corpo  = _kpis([
            {'valor': total_forn,         'label': 'Fornecedores Ativos', 'cor': 'blue'},
            {'valor': total_rmas,         'label': 'RMAs em Aberto',     'cor': 'blue'},
            {'valor': _money(total_valor),'label': 'Valor Total',         'cor': 'blue'},
            {'valor': total_atr,          'label': 'Com SLA Atrasado',    'cor': 'red'},
        ])

        # Ranking top 10 por valor
        top10 = dados[:10]
        if top10:
            itens = [(d.nome, d.qtd, _money(d.valor)) for d in top10]
            corpo += _ranking(itens, 'Top 10 Fornecedores por Volume (RMAs em Aberto)', 'RMAs')

        # Excel completo
        cols_xl = ['Fornecedor', 'RMAs em Aberto', 'Valor Total (R$)',
                   'RMAs em Atraso', '% Atraso']
        linhas_xl = []
        for d in dados:
            atr = atraso_por_forn.get(d.id, 0)
            pct = round(atr / d.qtd * 100) if d.qtd else 0
            linhas_xl.append([d.nome, d.qtd, round(d.valor, 2), atr, f'{pct}%'])
        xl   = _excel(cols_xl, linhas_xl, 'Por Fornecedor')
        data = datetime.now().strftime('%Y%m%d')

        if not dados:
            corpo += _aviso_sem_dados()
        _enviar_email(
            cfg, dest,
            f'[WMS RMA] Fornecedores — {total_forn} ativos · {_money(total_valor)} em aberto',
            _email('Relatório por Fornecedor',
                   f'{total_forn} fornecedores · {total_rmas} RMAs · {_money(total_valor)}', corpo),
            xl, f'fornecedores_{data}.xlsx',
        )


# ── Scheduler ─────────────────────────────────────────────────────────────────

FUNCOES_RELATORIO = {
    'atraso':     relatorio_atraso,
    'aging':      relatorio_aging,
    'diario':     relatorio_diario,
    'fornecedor': relatorio_fornecedor,
}


def iniciar_scheduler(app):
    global _scheduler
    from apscheduler.schedulers.background import BackgroundScheduler
    _scheduler = BackgroundScheduler(timezone='America/Sao_Paulo')
    with app.app_context():
        from app.models import AgendamentoRelatorio
        for ag in AgendamentoRelatorio.query.filter_by(ativo=True).all():
            _registrar_job(app, ag)
    _scheduler.start()
    logger.info('Scheduler iniciado.')
    return _scheduler


def _registrar_job(app, ag):
    from apscheduler.triggers.cron import CronTrigger
    fn = FUNCOES_RELATORIO.get(ag.relatorio)
    if not fn or not ag.get_dias():
        return
    hora, minuto = ag.hora.split(':') if ':' in ag.hora else ('8', '0')
    trigger = CronTrigger(
        day_of_week=','.join(ag.get_dias()),
        hour=int(hora), minute=int(minuto),
        timezone='America/Sao_Paulo',
    )
    job_id = f'relatorio_{ag.relatorio}'
    if _scheduler.get_job(job_id):
        _scheduler.remove_job(job_id)
    _scheduler.add_job(fn, trigger, args=[app], id=job_id, replace_existing=True)
    logger.info('Job agendado: %s às %s', ag.relatorio, ag.hora)


def recarregar_jobs(app):
    if not _scheduler:
        return
    with app.app_context():
        from app.models import AgendamentoRelatorio
        for ag in AgendamentoRelatorio.query.all():
            if ag.ativo:
                _registrar_job(app, ag)
            else:
                job_id = f'relatorio_{ag.relatorio}'
                if _scheduler.get_job(job_id):
                    _scheduler.remove_job(job_id)
