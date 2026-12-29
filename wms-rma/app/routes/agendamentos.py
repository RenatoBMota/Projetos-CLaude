from flask import Blueprint, render_template, redirect, url_for, flash, request, current_app
from flask_login import login_required
from app.extensions import db
from app.models import AgendamentoRelatorio, RELATORIOS_DISPONIVEIS, DIAS_SEMANA, Roles
from app.utils import role_required

bp = Blueprint('agendamentos', __name__, url_prefix='/configuracoes/agendamentos')


@bp.route('/')
@login_required
@role_required(Roles.ADMIN, Roles.SUPERVISOR)
def index():
    agendamentos = {a.relatorio: a for a in AgendamentoRelatorio.query.all()}
    return render_template('agendamentos/index.html',
                           agendamentos=agendamentos,
                           relatorios=RELATORIOS_DISPONIVEIS,
                           dias_semana=DIAS_SEMANA)


@bp.route('/<relatorio>/salvar', methods=['POST'])
@login_required
@role_required(Roles.ADMIN)
def salvar(relatorio):
    chaves_validas = {r[0] for r in RELATORIOS_DISPONIVEIS}
    if relatorio not in chaves_validas:
        flash('Relatório inválido.', 'danger')
        return redirect(url_for('agendamentos.index'))

    ag = AgendamentoRelatorio.query.filter_by(relatorio=relatorio).first()
    if not ag:
        ag = AgendamentoRelatorio(relatorio=relatorio)
        db.session.add(ag)

    hora = request.form.get('hora', '08:00').strip() or '08:00'
    dias = request.form.getlist('dias')
    dias_validos = [d for d in dias if d in {str(i) for i in range(7)}]

    ag.hora        = hora
    ag.dias_semana = ','.join(dias_validos)
    ag.ativo       = bool(request.form.get('ativo')) and bool(dias_validos)
    db.session.commit()

    from app.scheduler import recarregar_jobs
    recarregar_jobs(current_app._get_current_object())

    flash(f'Agendamento do relatório "{relatorio}" salvo.', 'success')
    return redirect(url_for('agendamentos.index'))


@bp.route('/<relatorio>/enviar-agora', methods=['POST'])
@login_required
@role_required(Roles.ADMIN)
def enviar_agora(relatorio):
    from app.scheduler import FUNCOES_RELATORIO
    fn = FUNCOES_RELATORIO.get(relatorio)
    if not fn:
        flash('Relatório inválido.', 'danger')
        return redirect(url_for('agendamentos.index'))
    try:
        fn(current_app._get_current_object())
        flash(f'Relatório "{relatorio}" enviado agora com sucesso.', 'success')
    except Exception as e:
        flash(f'Erro ao enviar: {e}', 'danger')
    return redirect(url_for('agendamentos.index'))
