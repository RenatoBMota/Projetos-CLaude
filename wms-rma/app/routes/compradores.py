from flask import Blueprint, render_template, request, redirect, url_for, flash
from flask_login import login_required
from sqlalchemy import func
from app.extensions import db
from app.models import Comprador, FornecedorComprador, Fornecedor, RMA, EstadoRMA, Roles
from app.utils import role_required

bp = Blueprint('compradores', __name__, url_prefix='/compradores')


def _rmas_comprador_q(comprador):
    return RMA.query.join(
        FornecedorComprador,
        RMA.fornecedor_id == FornecedorComprador.fornecedor_id
    ).filter(FornecedorComprador.comprador_id == comprador.id)


@bp.route('/')
@login_required
def index():
    compradores = Comprador.query.order_by(Comprador.nome).all()

    dados_raw = db.session.query(
        FornecedorComprador.comprador_id,
        func.count(RMA.id).label('total_rmas'),
        func.sum(db.case((RMA.estado.notin_([EstadoRMA.FINALIZADO, EstadoRMA.CANCELADO]), 1), else_=0)).label('em_aberto'),
        func.sum(db.cast(RMA.valor_produto, db.Float)).label('valor_total'),
    ).join(RMA, RMA.fornecedor_id == FornecedorComprador.fornecedor_id)\
     .group_by(FornecedorComprador.comprador_id).all()

    kpi_map = {r.comprador_id: r for r in dados_raw}

    fornec_count = db.session.query(
        FornecedorComprador.comprador_id,
        func.count(FornecedorComprador.id).label('qtd')
    ).group_by(FornecedorComprador.comprador_id).all()
    fornec_map = {r.comprador_id: r.qtd for r in fornec_count}

    total_compradores   = len(compradores)
    total_vinculados    = sum(fornec_map.values()) if fornec_map else 0
    total_rmas_abertos  = sum(int(r.em_aberto or 0) for r in dados_raw)

    atrasos_raw = db.session.query(
        FornecedorComprador.comprador_id,
        func.count(RMA.id).label('qtd')
    ).join(RMA, RMA.fornecedor_id == FornecedorComprador.fornecedor_id)\
     .join(RMA.prazo_sla)\
     .filter(
         db.text("prazos_sla.em_atraso = 1"),
         RMA.estado.notin_([EstadoRMA.FINALIZADO, EstadoRMA.CANCELADO])
     ).group_by(FornecedorComprador.comprador_id).all()
    atraso_map    = {r.comprador_id: r.qtd for r in atrasos_raw}
    total_atrasos = sum(atraso_map.values()) if atraso_map else 0

    return render_template('compradores/index.html',
        compradores=compradores,
        kpi_map=kpi_map,
        fornec_map=fornec_map,
        atraso_map=atraso_map,
        total_compradores=total_compradores,
        total_vinculados=total_vinculados,
        total_rmas_abertos=total_rmas_abertos,
        total_atrasos=total_atrasos,
    )


@bp.route('/novo', methods=['GET', 'POST'])
@login_required
def novo():
    if request.method == 'POST':
        nome   = request.form.get('nome', '').strip()
        codigo_raw = request.form.get('codigo', '').strip()
        email  = request.form.get('email', '').strip() or None
        ativo  = request.form.get('ativo') == '1'

        if not nome:
            flash('Nome é obrigatório.', 'danger')
            return render_template('compradores/form.html', comprador=None)

        codigo = int(codigo_raw) if codigo_raw.isdigit() else None
        if codigo and Comprador.query.filter_by(codigo=codigo).first():
            flash('Já existe um comprador com esse código.', 'danger')
            return render_template('compradores/form.html', comprador=None)

        c = Comprador(nome=nome, codigo=codigo, email=email, ativo=ativo)
        db.session.add(c)
        db.session.commit()
        flash('Comprador criado com sucesso.', 'success')
        return redirect(url_for('compradores.detalhe', comp_id=c.id))

    return render_template('compradores/form.html', comprador=None)


@bp.route('/<int:comp_id>')
@login_required
def detalhe(comp_id):
    comprador = Comprador.query.get_or_404(comp_id)

    fcs = FornecedorComprador.query.filter_by(comprador_id=comp_id)\
        .join(Fornecedor, FornecedorComprador.fornecedor_id == Fornecedor.id)\
        .order_by(Fornecedor.nome).all()

    vinculados_ids = {fc.fornecedor_id for fc in fcs}
    todos_forn = Fornecedor.query.filter_by(ativo=True).order_by(Fornecedor.nome).all()
    nao_vinculados = [f for f in todos_forn if f.id not in vinculados_ids]

    rmas_q = _rmas_comprador_q(comprador)
    total_rmas   = rmas_q.count()
    em_aberto    = rmas_q.filter(RMA.estado.notin_([EstadoRMA.FINALIZADO, EstadoRMA.CANCELADO])).count()
    rmas_recentes = rmas_q.order_by(RMA.criado_em.desc()).limit(20).all()

    em_atraso = sum(1 for r in rmas_recentes if r.em_atraso)

    valor_total_raw = db.session.query(func.sum(db.cast(RMA.valor_produto, db.Float)))\
        .join(FornecedorComprador, RMA.fornecedor_id == FornecedorComprador.fornecedor_id)\
        .filter(FornecedorComprador.comprador_id == comp_id).scalar() or 0

    rma_por_fornec = {}
    for fc in fcs:
        cnt = RMA.query.filter_by(fornecedor_id=fc.fornecedor_id).count()
        rma_por_fornec[fc.fornecedor_id] = cnt

    return render_template('compradores/detalhe.html',
        comprador=comprador,
        fcs=fcs,
        nao_vinculados=nao_vinculados,
        total_rmas=total_rmas,
        em_aberto=em_aberto,
        em_atraso=em_atraso,
        valor_total=valor_total_raw,
        rmas_recentes=rmas_recentes,
        rma_por_fornec=rma_por_fornec,
    )


@bp.route('/<int:comp_id>/editar', methods=['POST'])
@login_required
def editar(comp_id):
    comprador = Comprador.query.get_or_404(comp_id)
    comprador.nome  = request.form.get('nome', comprador.nome).strip()
    comprador.email = request.form.get('email', '').strip() or None
    comprador.ativo = request.form.get('ativo') == '1'
    db.session.commit()
    flash('Comprador atualizado.', 'success')
    return redirect(url_for('compradores.detalhe', comp_id=comp_id))


@bp.route('/importar', methods=['GET', 'POST'])
@login_required
def importar():
    resultado = None
    if request.method == 'POST':
        arquivo = request.files.get('arquivo')
        if not arquivo or not arquivo.filename.endswith('.xlsx'):
            flash('Envie um arquivo .xlsx válido.', 'danger')
            return render_template('compradores/importar.html', resultado=None)

        try:
            import openpyxl, xlrd as _xlrd

            filename = arquivo.filename.lower()
            rows_raw = []

            header_row = []
            if filename.endswith('.xls'):
                import tempfile, os
                with tempfile.NamedTemporaryFile(suffix='.xls', delete=False) as tmp:
                    arquivo.save(tmp.name)
                    tmp_path = tmp.name
                try:
                    _wb = _xlrd.open_workbook(tmp_path)
                    _ws = _wb.sheet_by_index(0)
                    if _ws.nrows > 0:
                        header_row = [_ws.cell_value(0, c) for c in range(_ws.ncols)]
                    for ri in range(1, _ws.nrows):
                        rows_raw.append([_ws.cell_value(ri, c) for c in range(_ws.ncols)])
                finally:
                    os.unlink(tmp_path)
            elif filename.endswith('.xlsx'):
                wb = openpyxl.load_workbook(arquivo, data_only=True)
                ws = wb.active
                first = True
                for row in ws.iter_rows(min_row=1, values_only=True):
                    if first:
                        header_row = list(row)
                        first = False
                        continue
                    rows_raw.append(list(row))
            else:
                flash('Envie um arquivo .xlsx ou .xls válido.', 'danger')
                return render_template('compradores/importar.html', resultado=None)

            criados    = 0
            vinculados = 0
            nao_encontrados = []

            # detecta formato pelo cabeçalho
            is_produto_fmt = (len(header_row) > 8 and
                              str(header_row[8] or '').strip() in ('Cód.Comprador', 'Cod.Comprador', 'CÓD.COMPRADOR'))
            idx_comp_cod  = 8 if is_produto_fmt else 4
            idx_comp_nome = 9 if is_produto_fmt else 5

            for row in rows_raw:
                if not row or not any(row):
                    continue

                nome_forn     = str(row[1]).strip() if len(row) > 1 and row[1] else ''
                codigo_comp_v = row[idx_comp_cod]  if len(row) > idx_comp_cod  else None
                nome_comp     = str(row[idx_comp_nome]).strip() if len(row) > idx_comp_nome and row[idx_comp_nome] else ''

                if not nome_comp or not nome_forn:
                    continue

                try:
                    codigo_comp = int(float(str(codigo_comp_v))) if codigo_comp_v is not None else None
                except (ValueError, TypeError):
                    codigo_comp = None

                comprador = Comprador.query.filter_by(codigo=codigo_comp).first() if codigo_comp else None
                if not comprador:
                    comprador = Comprador.query.filter(
                        Comprador.nome.ilike(nome_comp)
                    ).first()
                if not comprador:
                    comprador = Comprador(nome=nome_comp, codigo=codigo_comp, ativo=True)
                    db.session.add(comprador)
                    db.session.flush()
                    criados += 1

                fornecedor = Fornecedor.query.filter(
                    Fornecedor.nome.ilike(nome_forn)
                ).first()
                if not fornecedor:
                    nao_encontrados.append(nome_forn)
                    continue

                existe = FornecedorComprador.query.filter_by(
                    fornecedor_id=fornecedor.id,
                    comprador_id=comprador.id
                ).first()
                if not existe:
                    db.session.add(FornecedorComprador(
                        fornecedor_id=fornecedor.id,
                        comprador_id=comprador.id
                    ))
                    vinculados += 1

            db.session.commit()
            resultado = {
                'criados':    criados,
                'vinculados': vinculados,
                'nao_encontrados': list(set(nao_encontrados)),
            }
        except Exception as e:
            db.session.rollback()
            flash(f'Erro ao importar: {e}', 'danger')

    return render_template('compradores/importar.html', resultado=resultado)


@bp.route('/importar-produtos', methods=['GET', 'POST'])
@login_required
@role_required(Roles.ADMIN)
def importar_produtos():
    resultado = None
    if request.method == 'POST':
        arquivo = request.files.get('arquivo')
        if not arquivo:
            flash('Nenhum arquivo enviado.', 'danger')
            return render_template('compradores/importar_produtos.html', resultado=None)

        import tempfile, os, xlrd

        suffix = '.xls'
        with tempfile.NamedTemporaryFile(suffix=suffix, delete=False) as tmp:
            arquivo.save(tmp.name)
            tmp_path = tmp.name

        try:
            wb = xlrd.open_workbook(tmp_path)
            ws = wb.sheet_by_index(0)

            vinculados = 0
            nao_encontrados_prod = []
            nao_encontrados_comp = []
            sem_comprador = 0

            from app.models import Produto
            comp_cache = {str(int(c.codigo)): c for c in Comprador.query.all() if c.codigo}

            for ri in range(1, ws.nrows):
                cod_prod = str(ws.cell_value(ri, 2)).strip().split('.')[0]
                cod_comp = ws.cell_value(ri, 8)

                if not cod_comp:
                    sem_comprador += 1
                    continue

                cod_comp_str = str(int(float(cod_comp)))

                produto = Produto.query.filter_by(codigo=cod_prod).first()
                if not produto:
                    if cod_prod not in nao_encontrados_prod:
                        nao_encontrados_prod.append(cod_prod)
                    continue

                comprador = comp_cache.get(cod_comp_str)
                if not comprador:
                    if cod_comp_str not in nao_encontrados_comp:
                        nao_encontrados_comp.append(cod_comp_str)
                    continue

                produto.comprador_id = comprador.id
                vinculados += 1

            db.session.commit()
            resultado = {
                'vinculados': vinculados,
                'nao_prod': nao_encontrados_prod,
                'nao_comp': nao_encontrados_comp,
                'sem_comprador': sem_comprador,
            }
        except Exception as e:
            db.session.rollback()
            flash(f'Erro ao importar: {e}', 'danger')
        finally:
            os.unlink(tmp_path)

    return render_template('compradores/importar_produtos.html', resultado=resultado)


@bp.route('/vincular', methods=['POST'])
@login_required
def vincular():
    comp_id  = request.form.get('comprador_id', type=int)
    forn_id  = request.form.get('fornecedor_id', type=int)
    if comp_id and forn_id:
        existe = FornecedorComprador.query.filter_by(
            fornecedor_id=forn_id, comprador_id=comp_id
        ).first()
        if not existe:
            db.session.add(FornecedorComprador(fornecedor_id=forn_id, comprador_id=comp_id))
            db.session.commit()
            flash('Fornecedor vinculado.', 'success')
        else:
            flash('Vínculo já existe.', 'warning')
    return redirect(url_for('compradores.detalhe', comp_id=comp_id))


@bp.route('/desvincular/<int:fc_id>', methods=['POST'])
@login_required
def desvincular(fc_id):
    fc = FornecedorComprador.query.get_or_404(fc_id)
    comp_id = fc.comprador_id
    db.session.delete(fc)
    db.session.commit()
    flash('Vínculo removido.', 'success')
    return redirect(url_for('compradores.detalhe', comp_id=comp_id))
