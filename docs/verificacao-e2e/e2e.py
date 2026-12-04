import re, json, itertools
from playwright.sync_api import sync_playwright, expect

BASE = 'http://127.0.0.1:5173'
import os
EMAIL, PASSWORD = os.environ['E2E_ADMIN_EMAIL'], os.environ['E2E_ADMIN_PASSWORD']  # administrador criado no banco LOCAL de teste
results = []
console_errors = []

def step(name):
    def deco(fn):
        try:
            fn(); results.append((name, True, ''))
        except Exception as e:
            results.append((name, False, (str(e).splitlines() or [repr(e)])[0][:200]))
        return fn
    return deco

with sync_playwright() as p:
    browser = p.chromium.launch()
    ctx = browser.new_context(viewport={'width': 1280, 'height': 900}, locale='pt-BR')
    imgs = itertools.cycle(['./img1.png', './img2.png', './img3.png'])
    ctx.route('https://res.cloudinary.com/**', lambda r: r.fulfill(path=next(imgs), content_type='image/png'))  # só o CDN é simulado
    page = ctx.new_page()
    page.on('console', lambda m: console_errors.append(m.text) if m.type == 'error' else None)
    page.on('pageerror', lambda e: console_errors.append('pageerror: ' + str(e)))

    @step('Portal público vazio mostra estado vazio amigável')
    def _():
        page.goto(BASE); expect(page.get_by_text('Ainda não há notícias publicadas.')).to_be_visible()

    @step('/admin sem login redireciona para a tela de login')
    def _():
        page.goto(BASE + '/admin'); expect(page).to_have_url(BASE + '/admin/login')

    @step('Login com senha errada mostra mensagem clara')
    def _():
        page.get_by_label('E-mail').fill(EMAIL); page.get_by_label('Senha').fill('errada-errada')
        page.get_by_role('button', name='Entrar').click()
        expect(page.get_by_text('E-mail ou senha inválidos.')).to_be_visible()

    @step('Login com campos vazios mostra aviso')
    def _():
        page.get_by_label('E-mail').fill(''); page.get_by_label('Senha').fill('')
        page.get_by_role('button', name='Entrar').click()
        expect(page.get_by_text('Informe o e-mail e a senha.')).to_be_visible()

    @step('Login válido entra no painel')
    def _():
        page.get_by_label('E-mail').fill(EMAIL); page.get_by_label('Senha').fill(PASSWORD)
        page.get_by_role('button', name='Entrar').click()
        expect(page).to_have_url(BASE + '/admin'); expect(page.get_by_role('heading', name='Notícias')).to_be_visible()

    old_cookie = {}
    @step('Cookie de sessão é HttpOnly + SameSite=Strict e JavaScript não consegue lê-lo')
    def _():
        c = [c for c in ctx.cookies() if c['name'] == 'portal_session'][0]
        old_cookie['v'] = c['value']
        assert c['httpOnly'] is True, c
        assert c['sameSite'] == 'Strict', c
        assert 'portal_session' not in page.evaluate('document.cookie')
        assert 'portal_session' not in page.evaluate('JSON.stringify(localStorage)+JSON.stringify(sessionStorage)')

    @step('Painel vazio mostra convite para criar a primeira notícia')
    def _():
        expect(page.get_by_text('Nenhuma notícia por aqui ainda.')).to_be_visible()

    @step('Categorias: criar, renomear e excluir')
    def _():
        page.get_by_role('link', name='Categorias').click()
        page.get_by_label('Nome da nova categoria').fill('Meio Ambiente')
        page.get_by_role('button', name='Adicionar categoria').click()
        expect(page.get_by_text('Categoria criada.')).to_be_visible(); expect(page.get_by_text('Meio Ambiente')).to_be_visible()
        page.locator('li', has_text='Meio Ambiente').get_by_role('button', name='Renomear').click()
        page.get_by_label('Novo nome para Meio Ambiente').fill('Ambiente')
        page.get_by_role('button', name='Salvar').click()
        expect(page.get_by_text('Categoria renomeada.')).to_be_visible()
        page.locator('li', has_text='Ambiente').get_by_role('button', name='Excluir').click()
        page.get_by_role('button', name='Excluir categoria').click()
        expect(page.get_by_text('Categoria excluída.')).to_be_visible()

    @step('Categoria duplicada mostra erro 409 em mensagem clara')
    def _():
        page.get_by_label('Nome da nova categoria').fill('Política')
        page.get_by_role('button', name='Adicionar categoria').click()
        expect(page.get_by_text('Já existe um registro com esses dados.')).to_be_visible()

    def fill_news(title, summary, content, category, image):
        page.goto(BASE + '/admin/noticias/nova')
        page.get_by_label('Título', exact=True).fill(title)
        page.get_by_label('Resumo', exact=True).fill(summary)
        page.get_by_label('Conteúdo', exact=True).fill(content)
        page.get_by_label('Categoria', exact=True).select_option(label=category)
        if image: page.set_input_files('#image', image); expect(page.locator('img[alt^="Pré-visualização"]')).to_be_visible()

    @step('Formulário: campos obrigatórios e mensagens de validação do servidor')
    def _():
        page.goto(BASE + '/admin/noticias/nova')
        page.get_by_role('button', name='Salvar', exact=True).click()
        expect(page.get_by_text('Envie uma imagem de capa.')).to_be_visible()
        expect(page.get_by_text('Selecione uma categoria.').first).to_be_visible()
        page.get_by_label('Título', exact=True).fill('ab'); page.get_by_label('Categoria', exact=True).select_option(label='Economia')
        page.set_input_files('#image', './img1.png'); expect(page.locator('img[alt^="Pré-visualização"]')).to_be_visible()
        page.get_by_role('button', name='Salvar', exact=True).click()
        expect(page.get_by_text('Título deve ter pelo menos 3 caracteres.')).to_be_visible()
        expect(page.get_by_text('Resumo deve ter pelo menos 10 caracteres.')).to_be_visible()
        page.screenshot(path='./shot_form_errors.png')

    @step('Upload: arquivo falso (texto com extensão .png) é recusado pelo servidor')
    def _():
        page.goto(BASE + '/admin/noticias/nova')
        page.set_input_files('#image', './fake.png')
        expect(page.get_by_text('O arquivo não é uma imagem válida')).to_be_visible()

    @step('Upload: PDF recusado pelo navegador; arquivo >4 MB recusado')
    def _():
        page.set_input_files('#image', './doc.pdf')
        expect(page.get_by_text('Formato não permitido. Envie JPG, PNG ou WebP.')).to_be_visible()
        page.set_input_files('#image', './big.png')
        expect(page.get_by_text('A imagem excede o limite de 4 MB.')).to_be_visible()

    def api_upload(name, mime, path):
        return ctx.request.post(BASE + '/api/admin/uploads', headers={'X-Requested-With': 'XMLHttpRequest'},
                                multipart={'image': {'name': name, 'mimeType': mime, 'buffer': open(path, 'rb').read()}})

    @step('Upload direto na API (sem passar pela interface): >4 MB = 413, PDF = 400, falso = 400, válido = 201')
    def _():
        assert api_upload('big.png', 'image/png', './big.png').status == 413
        assert api_upload('doc.pdf', 'application/pdf', './doc.pdf').status == 400
        assert api_upload('fake.png', 'image/png', './fake.png').status == 400
        ok = api_upload('img1.png', 'image/png', './img1.png')
        assert ok.status == 201 and ok.json()['data']['url'].startswith('https://res.cloudinary.com/')

    news = [
      ('Prefeitura anuncia novo plano de mobilidade urbana', 'Projeto prevê corredores exclusivos de ônibus e ampliação das ciclovias nos próximos dois anos.', 'O plano de mobilidade apresentado nesta semana prevê a criação de corredores exclusivos para ônibus.\n\nSegundo a prefeitura, as obras começam no primeiro semestre e devem beneficiar milhares de moradores.\n\nAs ciclovias também serão ampliadas.', 'Política', True),
      ('Startups da região batem recorde de investimento', 'Levantamento mostra crescimento de 40% nos aportes em empresas de tecnologia em relação ao ano anterior.', 'O levantamento divulgado hoje mostra que as startups da região captaram um volume recorde.\n\nOs setores de logística e saúde digital lideram.', 'Tecnologia', True),
      ('Time local vence e assume a liderança do campeonato', 'Vitória por 2 a 0 garantiu a ponta da tabela depois de cinco rodadas sem vencer.', 'Em jogo disputado no estádio municipal, o time da casa venceu com dois gols no segundo tempo.\n\nO técnico elogiou a postura da equipe.', 'Esportes', True),
      ('Rascunho que não deve aparecer no portal', 'Este texto ainda está em revisão e não foi publicado para os leitores.', 'Conteúdo em revisão que somente o painel administrativo pode enxergar até a publicação.', 'Cultura', False),
    ]
    for i, (t, s, c, cat, pub) in enumerate(news):
        @step(f'Cadastro pela interface: "{t[:38]}…" ({"salvar e publicar" if pub else "salvar rascunho"}) com upload de imagem')
        def _(t=t, s=s, c=c, cat=cat, pub=pub, i=i):
            fill_news(t, s, c, cat, ['./img1.png', './img2.png', './img3.png', './img1.png'][i])
            page.get_by_role('button', name='Salvar e publicar' if pub else 'Salvar', exact=True).click()
            expect(page.get_by_text('Notícia salva e publicada.' if pub else 'Notícia salva.')).to_be_visible()
            expect(page).to_have_url(BASE + '/admin')

    @step('Painel lista as 4 notícias com status corretos')
    def _():
        page.goto(BASE + '/admin')
        expect(page.locator('tbody tr')).to_have_count(4)
        expect(page.locator('tr', has_text='Rascunho que não deve').get_by_text('Rascunho', exact=True)).to_be_visible()
        expect(page.locator('tr', has_text='Prefeitura anuncia').get_by_text('Publicada')).to_be_visible()
        page.screenshot(path='./shot_admin_list.png')

    @step('Portal público: mostra só as publicadas (rascunho não aparece)')
    def _():
        page.goto(BASE)
        expect(page.get_by_role('link', name='Prefeitura anuncia novo plano de mobilidade urbana').first).to_be_visible()
        expect(page.get_by_text('Rascunho que não deve aparecer')).to_have_count(0)
        expect(page.locator('article.card')).to_have_count(3)
        page.screenshot(path='./shot_home.png', full_page=True)

    @step('Página individual mostra conteúdo completo em parágrafos')
    def _():
        page.get_by_role('link', name='Startups da região batem recorde de investimento').first.click()
        expect(page.get_by_role('heading', name='Startups da região batem recorde de investimento')).to_be_visible()
        expect(page.locator('.article-body p')).to_have_count(2)
        page.screenshot(path='./shot_article.png', full_page=True)

    @step('Notícia inexistente / rascunho no endereço público mostra "não encontrada"')
    def _():
        page.goto(BASE + '/noticias/4'); expect(page.get_by_text('Notícia não encontrada.')).to_be_visible()
        page.goto(BASE + '/noticias/99999'); expect(page.get_by_text('Notícia não encontrada.')).to_be_visible()

    @step('Filtro por categoria no menu')
    def _():
        page.goto(BASE); page.get_by_role('link', name='Esportes', exact=True).first.click()
        expect(page.locator('article.card')).to_have_count(1)
        expect(page.get_by_text('Time local vence')).to_be_visible()
        page.get_by_role('link', name='Cultura', exact=True).first.click()
        expect(page.get_by_text('Ainda não há notícias publicadas nesta seção.')).to_be_visible()

    @step('Paginação (12 notícias publicadas criadas pela API autenticada → 2 páginas)')
    def _():
        cat = ctx.request.get(BASE + '/api/admin/categories').json()['data'][0]['id']
        for k in range(9):
            r = ctx.request.post(BASE + '/api/admin/news', headers={'X-Requested-With': 'XMLHttpRequest'}, data={
                'title': f'Notícia extra {k+1}', 'summary': 'Resumo da notícia extra para testar a paginação.',
                'content': 'Conteúdo da notícia extra para testar a paginação do portal.', 'imageUrl': 'https://res.cloudinary.com/demo/image/upload/x.png', 'categoryId': cat})
            assert r.status == 201, r.text()
            assert ctx.request.patch(BASE + f"/api/admin/news/{r.json()['data']['id']}/publish", headers={'X-Requested-With': 'XMLHttpRequest'}).status == 200
        page.goto(BASE)
        expect(page.get_by_text('Página 1 de 2')).to_be_visible(); expect(page.locator('article.card')).to_have_count(9)
        page.get_by_role('button', name='Próxima').click()
        expect(page.get_by_text('Página 2 de 2')).to_be_visible(); expect(page.locator('article.card')).to_have_count(3)

    @step('Editar notícia pelo painel')
    def _():
        for item in ctx.request.get(BASE + '/api/admin/news?pageSize=50').json()['data']:
            if item['title'].startswith('Notícia extra'):
                assert ctx.request.delete(BASE + f"/api/admin/news/{item['id']}", headers={'X-Requested-With': 'XMLHttpRequest'}).status == 204
        page.goto(BASE + '/admin'); page.locator('tr', has_text='Startups da região').get_by_role('link', name='Editar').click()
        expect(page.get_by_label('Título', exact=True)).to_have_value('Startups da região batem recorde de investimento')
        page.get_by_label('Título', exact=True).fill('Startups da região batem novo recorde')
        page.get_by_role('button', name='Salvar', exact=True).click()
        expect(page.get_by_text('Notícia salva.')).to_be_visible()
        expect(page.locator('tr', has_text='Startups da região batem novo recorde')).to_have_count(1)

    @step('Despublicar tira do portal; publicar de novo devolve')
    def _():
        page.goto(BASE + '/admin?')
        page.locator('tr', has_text='Time local vence').get_by_role('button', name='Despublicar').click()
        expect(page.get_by_text('Notícia despublicada.')).to_be_visible()
        page.goto(BASE + '/?categoria=esportes'); expect(page.get_by_text('Ainda não há notícias publicadas nesta seção.')).to_be_visible()
        page.goto(BASE + '/admin'); page.locator('tr', has_text='Time local vence').get_by_role('button', name='Publicar').click()
        expect(page.get_by_text('Notícia publicada.')).to_be_visible()
        page.goto(BASE + '/?categoria=esportes'); expect(page.get_by_text('Time local vence')).to_be_visible()

    @step('Excluir notícia com confirmação (cancelar não exclui)')
    def _():
        page.goto(BASE + '/admin?'); page.locator('tr', has_text='Rascunho que não deve').get_by_role('button', name='Excluir').click()
        page.get_by_role('button', name='Cancelar').click()
        expect(page.locator('tr', has_text='Rascunho que não deve')).to_have_count(1)
        page.locator('tr', has_text='Rascunho que não deve').get_by_role('button', name='Excluir').click()
        page.get_by_role('button', name='Excluir notícia').click()
        expect(page.get_by_text('Notícia excluída.')).to_be_visible()
        expect(page.locator('tr', has_text='Rascunho que não deve')).to_have_count(0)

    @step('XSS: título/conteúdo com HTML malicioso é limpo e nada executa no portal')
    def _():
        fill_news('<img src=x onerror="window.__xss=1">Título limpo', 'Resumo com <script>window.__xss=2</script> script embutido.', 'Conteúdo com <b onmouseover="window.__xss=3">html</b> e <a href="javascript:window.__xss=4">link</a> perigosos.', 'Economia', './img2.png')
        page.get_by_role('button', name='Salvar e publicar').click(); expect(page.get_by_text('Notícia salva e publicada.')).to_be_visible()
        page.goto(BASE); page.get_by_role('link', name='Título limpo').first.click()
        expect(page.get_by_role('heading', name='Título limpo')).to_be_visible()
        assert page.evaluate('window.__xss === undefined')
        html = page.locator('article').inner_html()
        assert '<script' not in html and 'onerror' not in html and 'javascript:' not in html

    @step('Erro de comunicação com a API mostra mensagem e botão "Tentar novamente"')
    def _():
        page.route('**/api/news?*', lambda r: r.abort())
        page.goto(BASE); expect(page.get_by_text('Não foi possível se comunicar com a API')).to_be_visible()
        expect(page.get_by_role('button', name='Tentar novamente')).to_be_visible()
        page.unroute('**/api/news?*')
        page.get_by_role('button', name='Tentar novamente').click(); expect(page.locator('article.card').first).to_be_visible()

    @step('Layout mobile (390px) do portal e do painel')
    def _():
        m = browser.new_context(viewport={'width': 390, 'height': 800}, locale='pt-BR')
        m.route('https://res.cloudinary.com/**', lambda r: r.fulfill(path='./img1.png', content_type='image/png'))
        mp = m.new_page(); mp.goto(BASE); expect(mp.locator('article.card').first).to_be_visible()
        assert mp.evaluate('document.documentElement.scrollWidth <= window.innerWidth + 1'), 'overflow horizontal'
        mp.screenshot(path='./shot_mobile.png'); m.close()

    @step('Logout encerra a sessão; /admin volta ao login')
    def _():
        page.goto(BASE + '/admin?'); page.get_by_role('button', name='Sair').click()
        expect(page).to_have_url(BASE + '/admin/login')
        page.goto(BASE + '/admin'); expect(page).to_have_url(BASE + '/admin/login')

    @step('Token antigo (copiado antes do logout) NÃO funciona mais no servidor')
    def _():
        r = ctx.request.fetch(BASE + '/api/admin/news', headers={'Cookie': 'portal_session=' + old_cookie['v']})
        assert r.status == 401, r.status

    @step('Rate limit: 11ª tentativa de login errada recebe mensagem de bloqueio (429)')
    def _():
        page.goto(BASE + '/admin/login'); last = ''
        for _i in range(11):
            page.get_by_label('E-mail').fill(EMAIL); page.get_by_label('Senha').fill('errada-' + str(_i))
            page.get_by_role('button', name='Entrar').click(); page.wait_for_timeout(250)
        expect(page.get_by_text('Muitas tentativas de login')).to_be_visible()

    browser.close()

ok = sum(1 for r in results if r[1])
for name, passed, err in results: print(('PASSOU  ' if passed else 'FALHOU  ') + name + ('' if passed else f'\n        -> {err}'))
print(f'\nTOTAL: {ok}/{len(results)} passaram')
errs = [e for e in console_errors if 'Failed to load resource' not in e]
print('Erros de console inesperados:', errs or 'nenhum')
print('Erros de recurso (esperados: respostas 4xx/abort provocadas pelos testes):', len([e for e in console_errors if 'Failed to load resource' in e]))
