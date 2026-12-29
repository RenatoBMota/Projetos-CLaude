"""
scheduler.py — Envio agendado de relatórios por e-mail via APScheduler.
"""
import smtplib
import logging
from email.mime.multipart import MIMEMultipart
from email.mime.text import MIMEText
from datetime import datetime, timedelta

logger = logging.getLogger(__name__)

_scheduler = None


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


def _enviar_email(cfg, destinatarios, assunto, corpo_html):
    if not destinatarios:
        return
    try:
        server, remetente = _smtp_connect(cfg)
        for dest_email, dest_nome in destinatarios:
            msg = MIMEMultipart('alternative')
            msg['Subject'] = assunto
            msg['From']    = f'WMS RMA <{remetente}>'
            msg['To']      = dest_email
            msg.attach(MIMEText(corpo_html, 'html', 'utf-8'))
            server.sendmail(remetente, [dest_email], msg.as_string())
        server.quit()
        logger.info('E-mail "%s" enviado para %d destinatário(s).', assunto, len(destinatarios))
    except Exception as e:
        logger.error('Erro ao enviar e-mail "%s": %s', assunto, e)


def _html_header(titulo):
    return f"""
    <div style="font-family:Arial,sans-serif;max-width:700px;margin:0 auto;">
    <div style="background:#1E40AF;color:#fff;padding:16px 24px;border-radius:6px 6px 0 0;">
      <h2 style="margin:0;font-size:18px;">WMS RMA Enterprise</h2>
      <p style="margin:4px 0 0;font-size:13px;opacity:.85;">{titulo}</p>
    </div>
    <div style="border:1px solid #e2e8f0;border-top:none;padding:20px 24px;border-radius:0 0 6px 6px;">
    """


def _html_footer():
    agora = datetime.utcnow().strftime('%d/%m/%Y %H:%M')
    return f"""
    </div>
    <p style="text-align:center;color:#9ca3af;font-size:11px;margin-top:12px;">
      Gerado automaticamente em {agora} · WMS RMA Enterprise
    </p></div>"""


def _tabela_rmas(rmas, colunas):
    th = ''.join(
        f'<th style="background:#1E40AF;color:#fff;padding:8px 10px;text-align:left;">{c}</th>'
        for c in colunas['heads']
    )
    linhas = ''
    for i, rma in enumerate(rmas):
        bg = '#f8faff' if i % 2 == 0 else '#ffffff'
        td = ''.join(
            f'<td style="padding:7px 10px;border-bottom:1px solid #e2e8f0;">{v}</td>'
            for v in colunas['row'](rma)
        )
        linhas += f'<tr style="background:{bg};">{td}</tr>'
    return f'<table style="width:100%;border-collapse:collapse;font-size:13px;"><tr>{th}</tr>{linhas}</table>'


# ── Relatórios ────────────────────────────────────────────────────────────────

def relatorio_atraso(app):
    with app.app_context():
        from app.models import RMA, EstadoRMA, EmailAlerta, Configuracao
        cfg  = Configuracao.get_all_dict()
        dest = [(e.email, e.nome) for e in EmailAlerta.query.filter_by(ativo=True).all()
                if e.tem_relatorio('atraso')]
        rmas = RMA.query.filter(
            RMA.estado.notin_([EstadoRMA.FINALIZADO, EstadoRMA.CANCELADO]),
            RMA.em_atraso_col.is_(True) if hasattr(RMA, 'em_atraso_col') else True,
        ).order_by(RMA.recebido_em).all()
        rmas = [r for r in rmas if r.em_atraso]

        corpo = _html_header(f'RMAs em Atraso — {datetime.utcnow().strftime("%d/%m/%Y")}')
        corpo += f'<p style="color:#dc2626;font-weight:bold;">{len(rmas)} RMA(s) com SLA em atraso</p>'
        if rmas:
            corpo += _tabela_rmas(rmas, {
                'heads': ['Número', 'Fornecedor', 'Descrição', 'Dias em Aberto', 'Estado'],
                'row': lambda r: [
                    r.numero,
                    r.fornecedor.nome if r.fornecedor else '—',
                    (r.produto.descricao if r.produto else '—')[:40],
                    f'{r.dias_em_aberto}d',
                    r.estado_label,
                ],
            })
        corpo += _html_footer()
        _enviar_email(cfg, dest, '[WMS RMA] ⚠ RMAs em Atraso', corpo)


def relatorio_aging(app):
    with app.app_context():
        from app.models import RMA, EstadoRMA, EmailAlerta, Configuracao
        cfg  = Configuracao.get_all_dict()
        dest = [(e.email, e.nome) for e in EmailAlerta.query.filter_by(ativo=True).all()
                if e.tem_relatorio('aging')]
        rmas = RMA.query.filter(
            RMA.estado.notin_([EstadoRMA.FINALIZADO, EstadoRMA.CANCELADO])
        ).all()

        faixas = [('0-7d', 0, 7), ('8-15d', 8, 15), ('16-30d', 16, 30),
                  ('31-60d', 31, 60), ('60+d', 61, 9999)]
        corpo = _html_header(f'Aging de RMAs — {datetime.utcnow().strftime("%d/%m/%Y")}')
        corpo += f'<p>{len(rmas)} RMA(s) em aberto</p>'
        corpo += '<table style="width:100%;border-collapse:collapse;font-size:14px;">'
        corpo += '<tr><th style="text-align:left;padding:8px;background:#1E40AF;color:#fff;">Faixa</th>'
        corpo += '<th style="text-align:center;padding:8px;background:#1E40AF;color:#fff;">Qtd</th>'
        corpo += '<th style="text-align:center;padding:8px;background:#1E40AF;color:#fff;">% do Total</th></tr>'
        total = len(rmas) or 1
        for i, (label, ini, fim) in enumerate(faixas):
            qtd = sum(1 for r in rmas if ini <= r.dias_em_aberto <= fim)
            pct = round(qtd / total * 100)
            bg  = '#f8faff' if i % 2 == 0 else '#ffffff'
            corpo += f'<tr style="background:{bg};"><td style="padding:7px 10px;">{label}</td>'
            corpo += f'<td style="text-align:center;padding:7px;">{qtd}</td>'
            corpo += f'<td style="text-align:center;padding:7px;">{pct}%</td></tr>'
        corpo += '</table>'
        corpo += _html_footer()
        _enviar_email(cfg, dest, '[WMS RMA] Relatório de Aging', corpo)


def relatorio_diario(app):
    with app.app_context():
        from app.models import RMA, EstadoRMA, EmailAlerta, Configuracao
        cfg  = Configuracao.get_all_dict()
        dest = [(e.email, e.nome) for e in EmailAlerta.query.filter_by(ativo=True).all()
                if e.tem_relatorio('diario')]
        hoje  = datetime.utcnow().date()
        todos = RMA.query.all()
        abertos    = [r for r in todos if r.estado not in (EstadoRMA.FINALIZADO, EstadoRMA.CANCELADO)]
        atrasados  = [r for r in abertos if r.em_atraso]
        finalizados_hoje = [r for r in todos
                            if r.finalizado_em and r.finalizado_em.date() == hoje]
        recebidos_hoje   = [r for r in todos
                            if r.recebido_em and r.recebido_em.date() == hoje]

        corpo = _html_header(f'Resumo Diário — {hoje.strftime("%d/%m/%Y")}')
        corpo += f'''
        <table style="width:100%;border-collapse:collapse;margin-bottom:16px;">
          <tr>
            <td style="padding:12px;background:#eff6ff;border-radius:6px;text-align:center;width:25%;">
              <div style="font-size:28px;font-weight:bold;color:#1E40AF;">{len(abertos)}</div>
              <div style="font-size:12px;color:#64748b;">Em Aberto</div>
            </td>
            <td style="width:4%;"></td>
            <td style="padding:12px;background:#fef2f2;border-radius:6px;text-align:center;width:25%;">
              <div style="font-size:28px;font-weight:bold;color:#dc2626;">{len(atrasados)}</div>
              <div style="font-size:12px;color:#64748b;">Em Atraso</div>
            </td>
            <td style="width:4%;"></td>
            <td style="padding:12px;background:#f0fdf4;border-radius:6px;text-align:center;width:25%;">
              <div style="font-size:28px;font-weight:bold;color:#16a34a;">{len(finalizados_hoje)}</div>
              <div style="font-size:12px;color:#64748b;">Finalizados Hoje</div>
            </td>
            <td style="width:4%;"></td>
            <td style="padding:12px;background:#fff7ed;border-radius:6px;text-align:center;width:25%;">
              <div style="font-size:28px;font-weight:bold;color:#f59e0b;">{len(recebidos_hoje)}</div>
              <div style="font-size:12px;color:#64748b;">Recebidos Hoje</div>
            </td>
          </tr>
        </table>'''
        if atrasados:
            corpo += '<h4 style="color:#dc2626;margin:16px 0 8px;">RMAs em Atraso</h4>'
            corpo += _tabela_rmas(atrasados[:20], {
                'heads': ['Número', 'Fornecedor', 'Dias', 'Estado'],
                'row': lambda r: [r.numero,
                                  r.fornecedor.nome if r.fornecedor else '—',
                                  f'{r.dias_em_aberto}d', r.estado_label],
            })
        corpo += _html_footer()
        _enviar_email(cfg, dest, f'[WMS RMA] Resumo Diário {hoje.strftime("%d/%m")}', corpo)


def relatorio_fornecedor(app):
    with app.app_context():
        from app.models import RMA, EstadoRMA, EmailAlerta, Configuracao, Fornecedor
        from app.extensions import db
        from sqlalchemy import func
        cfg  = Configuracao.get_all_dict()
        dest = [(e.email, e.nome) for e in EmailAlerta.query.filter_by(ativo=True).all()
                if e.tem_relatorio('fornecedor')]

        dados = db.session.query(
            Fornecedor.nome,
            func.count(RMA.id).label('total'),
            func.sum(db.case((RMA.estado == EstadoRMA.FINALIZADO, 1), else_=0)).label('fin'),
        ).join(Fornecedor, RMA.fornecedor_id == Fornecedor.id)\
         .filter(RMA.estado.notin_([EstadoRMA.FINALIZADO, EstadoRMA.CANCELADO]))\
         .group_by(Fornecedor.id).order_by(db.desc('total')).all()

        corpo = _html_header(f'Relatório por Fornecedor — {datetime.utcnow().strftime("%d/%m/%Y")}')
        corpo += '<table style="width:100%;border-collapse:collapse;font-size:13px;">'
        corpo += '<tr>'
        for h in ['Fornecedor', 'RMAs em Aberto', 'Finalizados']:
            corpo += f'<th style="background:#1E40AF;color:#fff;padding:8px 10px;text-align:left;">{h}</th>'
        corpo += '</tr>'
        for i, (nome, total, fin) in enumerate(dados):
            bg = '#f8faff' if i % 2 == 0 else '#ffffff'
            corpo += f'<tr style="background:{bg};">'
            corpo += f'<td style="padding:7px 10px;border-bottom:1px solid #e2e8f0;">{nome}</td>'
            corpo += f'<td style="padding:7px 10px;border-bottom:1px solid #e2e8f0;">{total}</td>'
            corpo += f'<td style="padding:7px 10px;border-bottom:1px solid #e2e8f0;">{fin or 0}</td>'
            corpo += '</tr>'
        corpo += '</table>'
        corpo += _html_footer()
        _enviar_email(cfg, dest, '[WMS RMA] Relatório por Fornecedor', corpo)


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
    from apscheduler.triggers.cron import CronTrigger

    _scheduler = BackgroundScheduler(timezone='America/Sao_Paulo')

    with app.app_context():
        from app.models import AgendamentoRelatorio
        agendamentos = AgendamentoRelatorio.query.filter_by(ativo=True).all()
        for ag in agendamentos:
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
    dias_cron = ','.join(ag.get_dias())
    trigger = CronTrigger(
        day_of_week=dias_cron,
        hour=int(hora),
        minute=int(minuto),
        timezone='America/Sao_Paulo',
    )
    job_id = f'relatorio_{ag.relatorio}'
    if _scheduler.get_job(job_id):
        _scheduler.remove_job(job_id)
    _scheduler.add_job(fn, trigger, args=[app], id=job_id, replace_existing=True)
    logger.info('Job agendado: %s às %s nos dias %s', ag.relatorio, ag.hora, dias_cron)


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
