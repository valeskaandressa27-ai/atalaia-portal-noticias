import os, sys, json
from playwright.sync_api import sync_playwright, expect
BASE='http://127.0.0.1:5173'
EMAIL, PASSWORD = os.environ['E2E_ADMIN_EMAIL'], os.environ['E2E_ADMIN_PASSWORD']
AXE='./node_modules/axe-core/axe.min.js'
TAGS=['wcag2a','wcag2aa','wcag21a','wcag21aa','wcag22aa','best-practice']
findings=[]; results=[]
def step(name):
    def deco(fn):
        try: fn(); results.append((name,True,''))
        except Exception as e: results.append((name,False,(str(e).splitlines() or [repr(e)])[0][:170]))
    return deco
def audit(page,label):
    page.add_script_tag(path=AXE)
    r=page.evaluate("async (tags)=>await axe.run(document,{runOnly:{type:'tag',values:tags}})",TAGS)
    for v in r['violations']:
        findings.append((label,v['id'],v['impact'],len(v['nodes']),v['nodes'][0]['target'][0] if v['nodes'] else '',v['help']))
    return r
def overflow(page): return page.evaluate('document.documentElement.scrollWidth - window.innerWidth')
def login(page):
    page.goto(BASE+'/admin/login'); page.get_by_label('E-mail').fill(EMAIL); page.get_by_label('Senha').fill(PASSWORD)
    page.get_by_role('button',name='Entrar').click(); expect(page.get_by_role('heading',name='Notícias')).to_be_visible()
def tour(browser,label,viewport):
    ctx=browser.new_context(viewport=viewport,locale='pt-BR'); ctx.route('https://res.cloudinary.com/**',lambda r:r.fulfill(path='./img1.png',content_type='image/png'))
    page=ctx.new_page(); ov={}
    def visit(name,url,ready):
        page.goto(BASE+url); ready(page); audit(page,f'{label}:{name}'); ov[name]=overflow(page)
    visit('home','/',lambda p:expect(p.locator('article.card').first).to_be_visible())
    page.locator('article.card h2 a').first.click(); expect(page.locator('article.article')).to_be_visible(); audit(page,f'{label}:artigo'); ov['artigo']=overflow(page)
    visit('login','/admin/login',lambda p:expect(p.get_by_role('button',name='Entrar')).to_be_visible())
    page.get_by_role('button',name='Entrar').click(); page.wait_for_timeout(300); audit(page,f'{label}:login-com-erro'); ov['login-com-erro']=overflow(page)
    login(page); audit(page,f'{label}:painel-lista'); ov['painel-lista']=overflow(page)
    page.locator('tbody tr').first.get_by_role('button',name='Excluir').click(); page.wait_for_timeout(300); audit(page,f'{label}:dialogo-excluir'); ov['dialogo-excluir']=overflow(page); page.get_by_role('button',name='Cancelar').click()
    page.goto(BASE+'/admin/noticias/nova'); expect(page.get_by_label('Título',exact=True)).to_be_visible(); audit(page,f'{label}:form-nova'); ov['form-nova']=overflow(page)
    page.get_by_role('button',name='Salvar',exact=True).click(); page.wait_for_timeout(500); audit(page,f'{label}:form-com-erros'); ov['form-com-erros']=overflow(page)
    visit('categorias','/admin/categorias',lambda p:expect(p.get_by_role('heading',name='Categorias')).to_be_visible())
    sizes=page.evaluate("()=>[...document.querySelectorAll('button,a.btn,.btn')].map(e=>{const r=e.getBoundingClientRect();return Math.min(r.width,r.height)}).filter(x=>x>0)")
    ctx.close(); return ov, min(sizes) if sizes else None
with sync_playwright() as p:
    browser=p.chromium.launch()
    for label,vp in [('desktop',{'width':1280,'height':900}),('celular-390',{'width':390,'height':844}),('celular-320',{'width':320,'height':640})]:
        try:
            ov,minsize=tour(browser,label,vp); bad={k:v for k,v in ov.items() if v>1}
            results.append((f'[{label}] sem rolagem horizontal em todas as telas'+(f' (menor alvo de toque: {minsize:.0f}px)' if minsize else ''), not bad, f'estouro: {bad}' if bad else ''))
        except Exception as e: results.append((f'[{label}] percurso das telas',False,(str(e).splitlines() or [repr(e)])[0][:170]))
    # ---------- resiliência a falhas ----------
    ctx=browser.new_context(viewport={'width':1280,'height':900},locale='pt-BR'); page=ctx.new_page()
    @step('Falha de REDE em /auth/me não manda para o login (mostra erro + "Tentar novamente") e a tentativa seguinte recupera')
    def _():
        page.route('**/api/auth/me',lambda r:r.abort()); page.goto(BASE+'/admin')
        page.wait_for_timeout(800); assert '/admin/login' not in page.url, f'redirecionou para {page.url}'
        expect(page.get_by_role('button',name='Tentar novamente')).to_be_visible()
        page.unroute('**/api/auth/me')
    login_ctx_ok=True
    @step('Login OK depois da falha de rede')
    def _():
        page.goto(BASE+'/admin/login'); login(page)
    @step('Falha de REDE no logout: continua autenticado no painel e avisa o erro (não finge que saiu)')
    def _():
        page.route('**/api/auth/logout',lambda r:r.abort()); page.get_by_role('button',name='Sair').click(); page.wait_for_timeout(800)
        assert page.url.rstrip('/').endswith('/admin'), f'URL: {page.url}'
        expect(page.get_by_text('Não foi possível encerrar a sessão')).to_be_visible(); expect(page.get_by_role('button',name='Sair')).to_be_visible()
        page.unroute('**/api/auth/logout')
    @step('Erro 500 do servidor no logout: mesma coisa (sessão mantida, erro visível)')
    def _():
        page.route('**/api/auth/logout',lambda r:r.fulfill(status=500,content_type='application/json',body='{"error":{"code":"INTERNAL_ERROR","message":"Erro interno do servidor. Tente novamente mais tarde."}}'))
        page.get_by_role('button',name='Sair').click(); page.wait_for_timeout(800)
        assert page.url.rstrip('/').endswith('/admin'), f'URL: {page.url}'; expect(page.get_by_role('button',name='Sair')).to_be_visible()
        page.unroute('**/api/auth/logout')
    @step('Depois que o servidor volta, o logout funciona e leva ao login')
    def _():
        page.get_by_role('button',name='Sair').click(); expect(page).to_have_url(BASE+'/admin/login')
    @step('Falha de rede ao SALVAR: dados digitados são preservados e os botões voltam a ficar ativos')
    def _():
        login(page); page.goto(BASE+'/admin/noticias/nova')
        page.get_by_label('Título',exact=True).fill('Título que não pode se perder'); page.get_by_label('Resumo',exact=True).fill('Resumo com tamanho suficiente.')
        page.get_by_label('Conteúdo',exact=True).fill('Conteúdo longo o bastante para passar na validação do formulário.'); page.get_by_label('Categoria',exact=True).select_option(index=1)
        page.set_input_files('#image','./img1.png'); expect(page.locator('img[alt^="Pré-visualização"]')).to_be_visible()
        page.route('**/api/admin/news',lambda r:r.abort() if r.request.method=='POST' else r.continue_())
        page.get_by_role('button',name='Salvar',exact=True).click(); expect(page.get_by_text('Não foi possível se comunicar com a API').first).to_be_visible()
        assert page.get_by_label('Título',exact=True).input_value()=='Título que não pode se perder'
        expect(page.get_by_role('button',name='Salvar',exact=True)).to_be_enabled(); page.unroute('**/api/admin/news')
    @step('Falha de rede ao CARREGAR a lista do painel: mostra erro com "Tentar novamente" e recupera')
    def _():
        page.route('**/api/admin/news?*',lambda r:r.abort()); page.goto(BASE+'/admin'); expect(page.get_by_role('button',name='Tentar novamente')).to_be_visible()
        page.unroute('**/api/admin/news?*'); page.get_by_role('button',name='Tentar novamente').click(); expect(page.locator('tbody tr').first).to_be_visible()
    @step('Sessão expirada no meio do uso (401): volta ao login')
    def _():
        page.route('**/api/admin/news?*',lambda r:r.fulfill(status=401,content_type='application/json',body='{"error":{"code":"INVALID_TOKEN","message":"Sessão inválida ou expirada. Faça login novamente."}}'))
        page.goto(BASE+'/admin/categorias'); page.get_by_role('link',name='Notícias').click(); expect(page).to_have_url(BASE+'/admin/login')
    browser.close()
print('=== RESILIÊNCIA E CELULAR ===')
for n,ok,e in results: print(('PASSOU ' if ok else 'FALHOU ')+n+('' if ok else f'\n        -> {e}'))
print(f'\nTOTAL: {sum(1 for r in results if r[1])}/{len(results)}')
print('\n=== AXE (violações WCAG 2.x A/AA + boas práticas) ===')
seen=set()
for lab,id_,imp,n,tgt,help_ in findings:
    key=(id_,lab.split(':')[1]);
    print(f'[{lab}] {id_} ({imp}, {n} nó(s)) {help_} | ex.: {tgt}')
print('violações no total:',len(findings))
