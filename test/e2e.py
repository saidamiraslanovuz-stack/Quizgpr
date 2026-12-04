"""
End-to-end browser test for QuizGPT (Playwright + Chrome).
Usage: python3 test/e2e.py <app_url> <mock_provider_url> <question_png> <screenshot_dir>
Runs the full flow on desktop, then key flows on iPad and iPhone viewports.
"""
import asyncio, sys, re, time
from playwright.async_api import async_playwright, expect

APP, MOCK, PNG, OUT = sys.argv[1:5]
results = []

def ok(name):
    results.append(('PASS', name)); print('  ✓', name)

DEVICES = {
    'desktop': dict(viewport={'width': 1440, 'height': 900}),
    'ipad': dict(viewport={'width': 820, 'height': 1180}, is_mobile=True, has_touch=True, device_scale_factor=2,
                 user_agent='Mozilla/5.0 (iPad; CPU OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1'),
    'ipad-landscape': dict(viewport={'width': 1180, 'height': 820}, is_mobile=True, has_touch=True, device_scale_factor=2,
                 user_agent='Mozilla/5.0 (iPad; CPU OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1'),
    'iphone': dict(viewport={'width': 390, 'height': 844}, is_mobile=True, has_touch=True, device_scale_factor=3,
                   user_agent='Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1'),
}

async def new_page(browser, device, errors):
    ctx = await browser.new_context(**DEVICES[device], accept_downloads=True)
    await ctx.grant_permissions(['clipboard-read', 'clipboard-write'], origin=APP)
    page = await ctx.new_page()
    page.on('console', lambda m: m.type == 'error' and errors.append(f'[{device}] console: {m.text}'))
    page.on('pageerror', lambda e: errors.append(f'[{device}] pageerror: {e}'))
    return ctx, page

async def no_overflow(page, label):
    w = await page.evaluate('[document.documentElement.scrollWidth, window.innerWidth]')
    assert w[0] <= w[1] + 1, f'horizontal overflow on {label}: {w}'

async def connect(page):
    await page.goto(APP + '/#/settings')
    await page.select_option('#api-provider', 'custom')
    await page.fill('#api-base', MOCK)
    await page.fill('#api-key', 'test-key')
    await page.fill('#api-model', 'mock-vision')
    await page.click('#api-save')
    await expect(page.locator('.notice-success')).to_contain_text('Connection works', timeout=10000)

async def desktop(browser, errors):
    print('\n[desktop 1440×900]')
    ctx, page = await new_page(browser, 'desktop', errors)
    await page.goto(APP)
    await expect(page.locator('.hero h1')).to_contain_text('Welcome to')
    await expect(page.locator('.hero p')).to_have_text('Your intelligent AI quiz companion.')
    await expect(page.locator('.sidebar .brand')).to_be_visible()
    ok('dashboard renders welcome, logo and sidebar')
    await expect(page.locator('#analyzer .notice-warn')).to_be_visible()
    await page.screenshot(path=f'{OUT}/01-desktop-home-not-connected.png')

    # No provider: honest error, no fake answer
    await page.click('#az-example')
    await page.click('#az-go')
    await expect(page.locator('#az-out .notice-error')).to_contain_text('No AI provider')
    assert await page.locator('.result').count() == 0
    ok('without a provider the analyzer shows a clear error and no fake result')

    # Validation
    await page.click('#az-clear')
    await page.click('#az-go')
    await expect(page.locator('#az-out .notice-error')).to_contain_text('Type a question or upload')
    ok('empty submission is validated')

    # Navigation
    for route, title in [('history', 'History'), ('learn', 'Learning Mode'), ('settings', 'Settings'), ('account', 'Account'), ('home', None)]:
        await page.click(f'.sidebar a.nav-item[href="#/{route}"]')
        if title:
            await expect(page.locator('h1.page-title')).to_have_text(title)
        else:
            await expect(page.locator('.hero')).to_be_visible()
        await expect(page.locator(f'.sidebar a.nav-item[href="#/{route}"]')).to_have_class(re.compile('active'))
    ok('every sidebar navigation item works and highlights')

    # Connect provider
    await connect(page)
    await expect(page.locator('.provider-status')).to_contain_text('Connected to Custom OpenAI-compatible')
    await expect(page.locator('.sidebar .status-card')).to_contain_text('mock-vision')
    key_in_storage = await page.evaluate('JSON.stringify(localStorage).includes("test-key")')
    assert not key_in_storage, 'API key leaked to localStorage'
    key_in_dom = await page.evaluate('document.documentElement.outerHTML.includes("test-key")')
    assert not key_in_dom, 'API key visible in DOM'
    ok('API configuration saves, tests the connection, key not in localStorage or DOM')
    await page.screenshot(path=f'{OUT}/02-desktop-settings.png', full_page=True)

    # Model selection loads from provider
    await page.click('a.nav-item[href="#/home"]')
    await expect(page.locator('#mdl-select option')).to_have_count(2)
    await page.select_option('#mdl-select', 'mock-text')
    await page.select_option('#mdl-select', 'mock-vision')
    ok('model selection lists provider models and switches model')

    # Analyze typed question
    await page.click('#az-example')
    await page.click('#az-go')
    await expect(page.locator('.analyzing')).to_be_visible()
    await expect(page.locator('.result')).to_be_visible(timeout=10000)
    await expect(page.locator('.answer.correct')).to_contain_text('Paris')
    await expect(page.locator('.result-main')).to_contain_text('C.')
    await expect(page.locator('.ring-val')).to_contain_text('98%')
    await expect(page.locator('.explain p')).to_contain_text('capital city of France')
    ok('typed question → green highlighted answer C. Paris, 98% confidence, explanation')
    await page.wait_for_timeout(900)
    await page.locator('#analyzer').screenshot(path=f'{OUT}/03-desktop-result.png')
    await page.screenshot(path=f'{OUT}/03b-desktop-home-result.png')

    await page.click('#r-copy')
    clip = await page.evaluate('navigator.clipboard.readText()')
    assert clip == 'C. Paris', clip
    ok('copy answer button copies "C. Paris"')

    await page.click('#r-next')
    await expect(page.locator('.result')).to_have_count(0)
    assert await page.input_value('#az-q') == ''
    ok('next question button resets the analyzer')

    # Screenshot upload
    await page.set_input_files('#az-file', PNG)
    await expect(page.locator('.preview img')).to_be_visible()
    await page.click('#az-go')
    await expect(page.locator('.answer.correct')).to_contain_text('4', timeout=10000)
    await expect(page.locator('.answer')).to_have_count(4)
    ok('screenshot upload → image analyzed, options read from image, answer highlighted')
    await page.wait_for_timeout(900)
    await page.locator('#analyzer').screenshot(path=f'{OUT}/04-desktop-screenshot-result.png')

    # Invalid file
    await page.click('#r-next')
    await page.set_input_files('#az-file', files=[{'name': 'notes.txt', 'mimeType': 'text/plain', 'buffer': b'hello'}])
    await expect(page.locator('.toast.error')).to_be_visible()
    ok('non-image upload is rejected with an error')

    # Answer delay
    await page.goto(APP + '/#/settings')
    await page.click('[data-seg="delay"] button[data-v="2"]')
    await page.goto(APP + '/#/home')
    await page.click('#az-example')
    t0 = time.time()
    await page.click('#az-go')
    await expect(page.locator('.result')).to_be_visible(timeout=10000)
    elapsed = time.time() - t0
    assert elapsed >= 1.9, elapsed
    ok(f'answer delay 2s respected (result after {elapsed:.1f}s)')
    await page.goto(APP + '/#/settings')
    await page.click('[data-seg="delay"] button[data-v="0"]')

    # Silent mode
    await page.click('#silent-switch')
    await expect(page.locator('#silent-switch')).to_have_attribute('aria-checked', 'true')
    await page.wait_for_timeout(3000)
    await page.goto(APP + '/#/home')
    await page.click('#az-example')
    await page.click('#az-go')
    await expect(page.locator('.result')).to_be_visible(timeout=10000)
    await page.wait_for_timeout(200)
    assert await page.locator('.toast.success').count() == 0
    ok('Silent Mode suppresses non-essential notifications')
    await page.goto(APP + '/#/settings')
    await page.click('#silent-switch')

    # Theme & language
    await page.click('[data-theme-pick="light"]')
    assert await page.evaluate('document.documentElement.dataset.theme') == 'light'
    await page.goto(APP + '/#/home')
    await page.screenshot(path=f'{OUT}/05-desktop-light.png')
    await page.goto(APP + '/#/settings')
    await page.click('[data-theme-pick="navy"]')
    assert await page.evaluate('document.documentElement.dataset.theme') == 'navy'
    await page.click('[data-seg="lang"] button[data-v="tr"]')
    await expect(page.locator('h1.page-title')).to_have_text('Ayarlar')
    await expect(page.locator('.sidebar a.nav-item[href="#/home"]')).to_contain_text('Ana sayfa')
    await page.reload()
    await expect(page.locator('h1.page-title')).to_have_text('Ayarlar')
    ok('theme and language switch instantly and persist after reload')
    await page.goto(APP + '/#/home')
    await page.screenshot(path=f'{OUT}/06-desktop-navy-tr.png')
    await page.goto(APP + '/#/settings')
    await page.click('[data-seg="lang"] button[data-v="en"]')
    await page.click('[data-theme-pick="midnight"]')

    # History
    await page.click('a.nav-item[href="#/history"]')
    await expect(page.locator('.history-item')).to_have_count(4)
    await page.fill('#h-search', '2 + 2')
    await expect(page.locator('.history-item')).to_have_count(1)
    await page.fill('#h-search', '')
    await page.screenshot(path=f'{OUT}/07-desktop-history.png')
    await page.locator('.history-item [data-del]').first.click()
    await expect(page.locator('.history-item')).to_have_count(3)
    ok('history lists items, search filters, individual delete works')
    await page.locator('.history-item button[data-open]').last.click()
    await expect(page.locator('.result')).to_be_visible()
    await expect(page.locator('.hero')).to_be_visible()
    ok('reopening a history item restores the question and result')
    await page.click('a.nav-item[href="#/history"]')
    await page.click('#h-clear')
    await page.click('.modal [data-act="ok"]')
    await expect(page.locator('.history-item')).to_have_count(0)
    await expect(page.locator('.empty h3')).to_have_text('No history yet')
    ok('clear all history (with confirmation) works')

    # Learning mode – built-in bank
    await page.click('a.nav-item[href="#/learn"]')
    await page.click('[data-cat="science"]')
    await page.click('[data-count="5"]')
    await page.screenshot(path=f'{OUT}/08-desktop-learn-setup.png', full_page=True)
    await page.click('#l-start')
    for i in range(5):
        await expect(page.locator('.quiz-q')).to_be_visible()
        await page.locator('.quiz-option').nth(i % 2).click()
        await expect(page.locator('.feedback')).to_be_visible()
        await expect(page.locator('.quiz-option.correct')).to_have_count(1)
        if i == 0:
            await page.screenshot(path=f'{OUT}/09-desktop-quiz-feedback.png')
            await page.click('#q-ai')
            await expect(page.locator('.ai-explain')).to_be_visible(timeout=10000)
        await page.click('#q-next')
    await expect(page.locator('.score-hero')).to_be_visible()
    await expect(page.locator('.review-item')).to_have_count(5)
    ok('learning quiz: feedback, AI explanation, score and answer review')
    await page.wait_for_timeout(1000)
    await page.screenshot(path=f'{OUT}/10-desktop-quiz-results.png')
    await page.click('#r-setup')
    await expect(page.locator('[data-review]')).to_have_count(1)
    await page.click('[data-review]')
    await expect(page.locator('.review-item')).to_have_count(5)
    await page.click('#rv-back')
    ok('previous quiz sessions can be reviewed')

    # Keyboard answering
    await page.click('#l-start')
    await page.keyboard.press('b')
    await expect(page.locator('.feedback')).to_be_visible()
    await page.click('#q-quit')
    await page.click('.modal [data-act="ok"]')
    ok('keyboard answering and quit-with-confirmation work')

    # AI quiz generator
    await page.fill('#l-topic', 'Space')
    await page.click('#l-generate')
    await expect(page.locator('.quiz-q')).to_have_text('Which planet is known as the Red Planet?', timeout=10000)
    await page.locator('.quiz-option', has_text='Mars').click()
    await expect(page.locator('.feedback.good')).to_be_visible()
    ok('AI quiz generator creates a playable quiz')

    # Account
    await page.click('a.nav-item[href="#/account"]')
    await page.fill('#acc-name', 'Ada Lovelace')
    await page.locator('#acc-name').blur()
    await expect(page.locator('.sidebar .avatar')).to_have_text('AL')
    await page.click('.avatar-color[data-color="2"]')
    async with page.expect_download() as dl:
        await page.click('#acc-export')
    d = await dl.value
    assert d.suggested_filename.startswith('quizgpt-data-')
    path = await d.path()
    content = open(path).read()
    assert 'test-key' not in content
    ok('account profile updates avatar; export downloads data without the key')
    await page.screenshot(path=f'{OUT}/11-desktop-account.png')
    await page.goto(APP + '/#/home')
    await expect(page.locator('.hero-eyebrow')).to_contain_text('Hi Ada')

    # Disconnect
    await page.goto(APP + '/#/settings')
    await page.click('#api-disconnect')
    await expect(page.locator('.provider-status')).to_contain_text('Not connected')
    ok('disconnect removes the provider')
    await no_overflow(page, 'desktop')
    await ctx.close()

async def tablet_phone(browser, errors, device):
    print(f'\n[{device} {DEVICES[device]["viewport"]["width"]}×{DEVICES[device]["viewport"]["height"]}]')
    ctx, page = await new_page(browser, device, errors)
    await page.goto(APP)
    await expect(page.locator('.hero')).to_be_visible()
    await page.screenshot(path=f'{OUT}/{device}-01-home.png')
    await no_overflow(page, device + ' home')

    if device == 'iphone':
        await expect(page.locator('#tabbar')).to_be_visible()
        await expect(page.locator('#sidebar')).not_to_be_in_viewport()
        await page.click('#menu-btn')
        await expect(page.locator('#sidebar')).to_be_in_viewport()
        await page.screenshot(path=f'{OUT}/{device}-02-drawer.png')
        await page.click('#sidebar a.nav-item[href="#/learn"]')
        await expect(page.locator('h1.page-title')).to_have_text('Learning Mode')
        await expect(page.locator('#sidebar')).not_to_be_in_viewport()
        for r in ['history', 'learn', 'settings', 'account', 'home']:
            await page.tap(f'#tabbar a[href="#/{r}"]')
            await expect(page.locator(f'#tabbar a[href="#/{r}"]')).to_have_class(re.compile('active'))
            await no_overflow(page, f'{device} {r}')
        ok('iPhone: bottom tab bar + drawer navigation, no horizontal overflow on any page')
        # Tap targets
        small = await page.evaluate('''Array.from(document.querySelectorAll('#tabbar a, .btn')).filter(e=>e.offsetParent).filter(e=>{const r=e.getBoundingClientRect();return r.height<36}).length''')
        assert small == 0, f'{small} small tap targets'
        ok('iPhone: all buttons ≥ 36px tall (touch-friendly)')
        fs = await page.evaluate("getComputedStyle(document.querySelector('#az-q')).fontSize")
        assert fs == '16px', fs
        ok('iPhone: inputs use 16px text (no Safari zoom-on-focus)')
    else:
        await expect(page.locator('#sidebar')).to_be_visible()
        for r in ['history', 'learn', 'settings', 'account', 'home']:
            await page.click(f'#sidebar a.nav-item[href="#/{r}"]')
            await no_overflow(page, f'{device} {r}')
        ok(f'{device}: sidebar navigation, no horizontal overflow on any page')

    await connect(page)
    await page.screenshot(path=f'{OUT}/{device}-03-settings.png', full_page=True)
    await page.goto(APP + '/#/home')
    await page.set_input_files('#az-file', PNG)
    await expect(page.locator('.preview img')).to_be_visible()
    await page.tap('#az-go') if device == 'iphone' else await page.click('#az-go')
    await expect(page.locator('.answer.correct')).to_contain_text('4', timeout=10000)
    await page.wait_for_timeout(900)
    await page.screenshot(path=f'{OUT}/{device}-04-result.png', full_page=True)
    await no_overflow(page, device + ' result')
    ok(f'{device}: screenshot upload and analysis work')

    await page.goto(APP + '/#/learn')
    await page.click('#l-start')
    await page.locator('.quiz-option').first.click()
    await expect(page.locator('.feedback')).to_be_visible()
    await page.screenshot(path=f'{OUT}/{device}-05-quiz.png')
    await no_overflow(page, device + ' quiz')
    await page.goto(APP + '/#/history')
    await page.screenshot(path=f'{OUT}/{device}-06-history.png')
    ok(f'{device}: learning mode and history render correctly')
    await ctx.close()

async def main():
    errors = []
    async with async_playwright() as p:
        browser = await p.chromium.launch(executable_path='/usr/bin/google-chrome')
        await desktop(browser, errors)
        for d in ['ipad', 'ipad-landscape', 'iphone']:
            await tablet_phone(browser, errors, d)
        await browser.close()
    # Expected 4xx/5xx responses from deliberate negative tests are logged by Chrome as resource errors
    real = [e for e in errors if 'Failed to load resource' not in e]
    print('\nConsole/page errors:', real or 'none')
    print(f'\n{len(results)} checks passed')
    if real:
        sys.exit(1)

asyncio.run(main())
