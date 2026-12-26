// Run from the repository root with Playwright installed: node tests/assistant.cjs
// Browser requests are intercepted locally. No exchange, analytics, LLM or microphone access.
const { chromium } = require('playwright');
const path = require('node:path');
const assert = require('node:assert/strict');
(async () => {
  const browser = await chromium.launch({ channel: process.env.THS_BROWSER || 'msedge', headless: true });
  try {
    const p = await browser.newPage({ viewport: { width: 1440, height: 900 } });
    p.setDefaultTimeout(5000);
    const errors = [];
    let profileFixture = false;
    let llmMode = 'ok';
    p.on('pageerror', e => { errors.push(e.message); console.log('ERROR', e.stack?.slice(0, 280)); });
    await p.addInitScript(() => {
      window.speechSynthesis.speak = u => { window.spoken = u.text; };
      window.SpeechRecognition = class { start() { window.mic = this; } abort() {} };
    });
    await p.route('**/*', async route => {
      const url = new URL(route.request().url());
      if (url.host === 'localhost' && !url.port) {
        const file = url.pathname === '/logo_hs.png' ? path.resolve('logo_hs.png') : path.resolve('radar', url.pathname.endsWith('/') ? 'index.html' : path.basename(url.pathname));
        if (require('node:fs').existsSync(file)) return route.fulfill({ path: file });
      }
      if (url.hostname === 'localhost' && url.port === '20128') {
        if (llmMode === 'abort') return route.abort('connectionrefused');
        if (llmMode === '429') return route.fulfill({ status: 429, json: { error: 'rate limit' }, headers: { 'access-control-allow-origin': '*' } });
        return route.fulfill({
          json: {
            choices: [{
              message: {
                content: JSON.stringify({
                  reply: 'Тестовый ответ LLM строго по переданному снимку BTC.',
                  commands: ['Включи Уровни 20']
                })
              }
            }]
          },
          headers: { 'access-control-allow-origin': '*' }
        });
      }
      if (url.hostname === 'raw.githubusercontent.com' && url.pathname.endsWith('argus-signals.json')) {
        return route.fulfill({
          json: {
            updatedAt: new Date().toISOString(),
            universeSize: 100,
            durationSec: 4,
            items: [{
              rank: 1, symbol: 'SOL', price: 150, change24hPct: 4.2, dayVolumeUsd: 120000000, fundingHourlyPct: 0.004,
              tf: { '4h': { events: [{ system: 'trinity', code: 'TS1', dir: 'LONG', label: 'Trinity', barsAgo: 1 }], tradePlan: { score: 88 } } }
            }]
          },
          headers: { 'access-control-allow-origin': '*' }
        });
      }
      if (route.request().method() === 'POST' && url.hostname === 'api.hyperliquid.xyz') {
        const { type, req } = route.request().postDataJSON();
        if (type === 'candleSnapshot') {
          const { coin: s, interval: i } = req;
          const step = ({ '15m': 900, '1h': 3600, '4h': 14400, '1d': 86400 }[i] || 60) * 1000;
          const json = Array.from({ length: 500 }, (_, n) => {
            const t = (Math.floor(Date.now() / step) - 499 + n) * step;
            if (profileFixture && i === '1d' && n === 498)
              return { s, i, t, T:t+step-1, o:'96', h:'104', l:'95', c:'103', v:'245', n:12 };
            if (profileFixture && n === 490) return { s, i, t, T: t+step-1, o:'100', h:'112', l:'88', c:'100', v:'123', n:12 };
            return { s, i, t, T: t + step - 1, o: '100', h: '103', l: '98', c: String(100 + Math.sin(n)), v: '123', n: 12 };
          });
          return route.fulfill({ json, headers: { 'access-control-allow-origin': '*' } });
        }
      }
      return route.fulfill({ json: [], headers: { 'access-control-allow-origin': '*' } });
    });

    await p.goto('http://localhost/radar/index.html#PENDLE/1h');
    await p.click('#askTHS');
    const run = async q => {
      await p.fill('#thsAI form input', q);
      await p.press('#thsAI form input', 'Enter');
      return p.locator('.ai-reply').last().evaluate(e => e.firstChild.textContent);
    };
    const count = async () => [await p.locator('#options input:checked').count(), await p.locator('.u2-ind-card.is-on').count()];
    const context = () => p.locator('.ai-context').textContent();

    await p.waitForFunction(() => window.__THS_RADAR__.getState().data);

    // Check single-line header on 1440px
    const headerH = await p.locator('#thsUi2Top').evaluate(el => el.getBoundingClientRect().height);
    assert.ok(headerH <= 56, 'Header wrapped at 1440px: height=' + headerH);

    // Original v1 checks
    await p.click('[data-do=mic]');
    await p.evaluate(() => window.mic.onresult({ results: [[{ transcript: 'Импульсы и системы' }]] }));
    assert.ok(await p.isChecked('#thsP5HtfImpulse'));
    assert.equal(await p.locator('.ai-reply').last().locator('button').count(), 5);
    await p.locator('.ai-reply').last().getByText('Harmony Trinity HMS').click();
    await run('Оставь только Тринити и уровни');
    assert.deepEqual(await count(), [1, 1]);
    assert.ok(await p.isChecked('#sr'));
    assert.match(await run('Объясни Тринити'), /GAUSS/);
    await run('Верни как было');
    assert.ok(await p.isChecked('#thsP5HtfImpulse'));
    await run('Открой эфир на четырёх часах');
    assert.equal(await context(), 'ETH · 4H');
    await p.waitForFunction(() => window.__THS_RADAR__.getState().data);
    assert.match(await run('Что интересного сейчас?'), /ETH .*UTC.*ADX/);
    await p.locator('.ai-reply').last().locator('button').first().click();
    assert.ok(await p.isChecked('#sr'));
    await run('Чистый график');
    assert.deepEqual(await count(), [0, 0]);
    await run('включи уровни и неизвестную команду');
    assert.deepEqual(await count(), [0, 0]);
    await p.click('[data-do=mic]');
    await p.evaluate(() => window.mic.onerror({ error: 'not-allowed' }));
    assert.match(await p.locator('.ai-status').textContent(), /микрофон/);
    await p.click('[data-do=voice]');
    assert.match(await run('Баланс MAGNET'), /Лонги .*шорты/);
    const spokenTxt = await p.evaluate(() => window.spoken);
    assert.match(spokenTxt, /Магнет|MAGNET/);
    assert.ok(!spokenTxt.includes('·'), 'TTS must not receive raw middle dot: ' + spokenTxt);
    await run('Сводка каждые 5 минут');
    assert.match(await context(), /◷/);
    await p.keyboard.press('Escape');
    assert.ok(await p.isHidden('#thsAI'));
    assert.doesNotMatch(await context(), /◷/);
    await p.click('#askTHS');

    // v2 checks: ticker without verb, compound, integrations, utilities
    await run('BTC 4h');
    assert.equal(await context(), 'BTC · 4H');
    await run('эфир 4 часа');
    assert.equal(await context(), 'ETH · 4H');
    await run('Открой SOL 1h и сделай обзор');
    await p.waitForFunction(() => window.__THS_RADAR__.getState().coin === 'SOL' && window.__THS_RADAR__.getState().data);
    assert.match(await p.locator('.ai-reply').last().textContent(), /SOL .*UTC.*ADX/);
    assert.match(await run('Что по флэту?'), /Флэт|флэт/);
    assert.match(await run('Что с фандингом?'), /Деривативы|ставке/);
    assert.match(await run('Лесенка хода'), /Лесенка хода|Недостаточно/);
    assert.match(await run('Тема Бумага'), /Бумага/);
    assert.equal(await p.getAttribute('body', 'data-ths-theme'), 'paper');
    await run('Тема Полночь');

    // ARGUS PRO mock
    await run('Сигналы ARGUS');
    await p.waitForFunction(() => [...document.querySelectorAll('.ai-reply')].some(e => e.textContent.includes('TS1 LONG')));

    // Hybrid LLM checks: ok + safe command, 429 fallback, abort fallback
    await p.click('[data-do=settings]');
    await p.check('[data-set=enabled]');
    await p.click('[data-set=save]');
    assert.equal(await p.locator('.ai-mode-badge').textContent(), 'Гибрид');
    await p.click('[data-do=settings]');

    llmMode = 'ok';
    await run('Как лучше читать текущую ситуацию?');
    await p.waitForFunction(() => document.querySelector('.ai-reply.is-llm'));
    assert.ok(await p.isChecked('#sr'));

    llmMode = '429';
    await run('Объясни сценарии подробнее');
    await p.waitForFunction(() => [...document.querySelectorAll('.ai-reply')].some(e => e.textContent.includes('Лимит бесплатной квоты')));

    llmMode = 'abort';
    await run('Ещё один свободный вопрос');
    await p.waitForFunction(() => [...document.querySelectorAll('.ai-reply')].some(e => e.textContent.includes('LLM-шлюз недоступен')));

    // Reset back to local mode
    await p.click('[data-do=settings]');
    await p.click('[data-set=reset]');
    await p.click('[data-do=settings]');
    await run('Чистый график');

    // All 35 layers/systems check
    const all = await p.evaluate(() => [...document.querySelectorAll('.u2-lt-title,.u2-ind-title')].map(e => e.textContent));
    assert.equal(all.length, 35);
    for (const x of all) assert.match(await run('Включи ' + x), /Включено/);
    assert.deepEqual(await count(), [30, 5]);
    await run('Чистый график');

    for (const width of [1920, 1440, 1280, 1024, 768, 390, 360]) {
      await p.setViewportSize({ width, height: 850 });
      const [overflow, truncated, covered] = await p.evaluate(() => {
        const btn = document.querySelector('#askTHS');
        const box = document.querySelector('#thsAI [data-do=close]').getBoundingClientRect();
        return [
          document.documentElement.scrollWidth - innerWidth,
          btn.scrollWidth - btn.clientWidth,
          !document.elementFromPoint(box.x + 10, box.y + 10)?.closest('[data-do=close]')
        ];
      });
      console.log(width, { overflow, truncated, covered });
      assert.ok(overflow <= 1 && truncated <= 1 && !covered, 'layout ' + width);
    }
    // ARGUS symbol links should retain the selected signal, not just highlight a row.
    await p.setViewportSize({ width: 1366, height: 768 });
    await p.goto('http://localhost/radar/argus-pro.html');
    await p.locator('.sym-btn').first().click();
    await p.waitForFunction(() => window.__THS_RADAR__?.getState().data);
    assert.deepEqual(await p.evaluate(() => {
      const { coin, tf } = window.__THS_RADAR__.getState();
      return [coin, tf];
    }), ['SOL', '4h']);
    assert.ok(await p.locator('[data-ind="trinity"].is-on').count());
    await p.click('#fullscreen');
    await p.waitForSelector('#terminal.wide');
    const pngButton = p.getByText('📷 PNG', { exact: true });
    await pngButton.hover();
    assert.match(await pngButton.evaluate(el => getComputedStyle(el).backgroundImage), /gradient/);
    // A DOM-only swatch distinguishes the composed PNG from a bare chart canvas.
    await p.evaluate(() => {
      const mark = document.createElement('div');
      mark.style.cssText = 'position:absolute;left:30px;top:48px;width:16px;height:16px;background:#fa00af;z-index:999';
      document.querySelector('.plot').append(mark);
    });
    const [download] = await Promise.all([p.waitForEvent('download'), pngButton.click()]);
    assert.equal(download.suggestedFilename(), 'THS-RADAR-SOL-4h.png');
    const png = require('node:fs').readFileSync(await download.path());
    const pixel = await p.evaluate(async base64 => {
      const image = new Image();
      image.src = 'data:image/png;base64,' + base64;
      await image.decode();
      const canvas = document.createElement('canvas');
      const ctx = canvas.getContext('2d');
      ctx.drawImage(image, 0, 0);
      return [...ctx.getImageData(38, 56, 1, 1).data];
    }, png.toString('base64'));
    assert.deepEqual(pixel, [250, 0, 175, 255]);
    // A visible contour and interactive amounts must not depend on the Zones switch.
    profileFixture = true;
    await p.goto('http://localhost/radar/index.html#BTC/4h');
    await p.waitForFunction(() => window.__THS_RADAR__?.getState().data);
    await p.evaluate(() => {
      for (const box of document.querySelectorAll('#options input[type=checkbox]')) {
        if (box.checked !== (box.id === 'thsP6LiqProfile')) box.click();
      }
    });
    await p.locator('.mp-pin').first().waitFor();
    assert.equal(await p.locator('#layersCount').textContent(), 'Слои · 1');
    const totals = () => p.evaluate(() => {
      const m = window.__THS_P6_MAGNET__.getModel();
      return [m.totalShorts, m.totalLongs, m.nowSnap.shortBins.length];
    });
    const baseline = await totals();
    const config = (name, value) => p.evaluate(([name,value]) => {
      const control = document.querySelector('.mp-options [name='+name+']');
      control.value = value;
      control.dispatchEvent(new Event('input', { bubbles:true }));
    }, [name,value]);
    await config('range','20');
    await config('mode','bars');
    await config('label','off');
    await p.waitForFunction(() => !document.querySelector('.mp-pin'));
    assert.deepEqual(await totals(),baseline);
    await config('label','amount');
    await config('mode','curve');
    await p.locator('.mp-pin').first().click();
    await p.locator('.mp-tip button').click();
    assert.match(await p.locator('.ai-reply').last().innerText(), /Выбранная зона/);
    assert.match(await run('Сколько шортов над ценой?'), /Шорты выше цены/);
    assert.match(await run('Где ближайший магнит?'), /Ближайшая зона/);
    assert.match(await run('Покажи пять крупнейших скоплений'), /Крупные скопления/);
    await p.reload();
    await p.locator('.mp-pin').first().waitFor();
    assert.equal(await p.locator('.mp-options [name=count]').inputValue(),'5');
    assert.equal(await p.locator('.mp-options [name=range]').inputValue(),'20');
    await p.setViewportSize({width:390,height:844});
    await p.waitForFunction(() => document.querySelector('.mp-canvas').width < 390);
    const boxes = await p.locator('.mp-pin').evaluateAll(elements => elements.map(e => e.getBoundingClientRect().toJSON()));
    assert.ok(boxes.length);
    for (const [i, box] of boxes.entries()) {
      assert.ok(box.left >= 0 && box.right <= 390);
      assert.ok(boxes.slice(0,i).every(b => b.bottom <= box.top || b.top >= box.bottom));
    }
    await p.evaluate(() => {
      for (const id of ['thsP7Vector','thsP5HtfImpulse']) {
        const box = document.getElementById(id);
        if (!box.checked) box.click();
      }
    });
    for (const width of [1366,390,360]) {
      await p.setViewportSize({width,height:850});
      await p.evaluate(() => {
        const {chart,series} = window.__THS_RADAR__;
        series.priceScale().setAutoScale(false);
        chart.timeScale().setVisibleLogicalRange({from:10,to:65});
      });
      await p.click('#alignChart');
      await p.waitForFunction(() => {
        const {chart,series,getState} = window.__THS_RADAR__;
        const scale = chart.timeScale();
        const x = scale.logicalToCoordinate(getState().bars.length-1);
        return series.priceScale().options().autoScale && x > 0 &&
          x + window.__THS_LANES__.profileSpace() + 28 < scale.width() &&
          document.querySelector('.ths-p7-svg path') &&
          document.querySelector('.ths-p5-flat-svg rect[rx="9.5"]');
      });
      const layout = await p.evaluate(() => {
        const {chart} = window.__THS_RADAR__;
        const boundary=chart.timeScale().width()-window.__THS_LANES__.profileSpace();
        const paths=[...document.querySelectorAll('.ths-p7-svg path')].map(e=>e.getBBox());
        const labels=[...document.querySelectorAll('.mp-pin, .ths-p5-flat-svg rect[rx="9.5"], .ths-p7-svg rect, .ths-glass-pill')]
          .map(e=>e.getBoundingClientRect()).filter(b=>b.width && b.height);
        const overlap=labels.some((a,i)=>labels.slice(i+1).some(b=>
          a.left<b.right && a.right>b.left && a.top<b.bottom && a.bottom>b.top));
        return {boundary,end:Math.max(...paths.map(b=>b.x+b.width)),overlap};
      });
      assert.equal(layout.overlap,false,JSON.stringify({width,layout}));
      assert.ok(layout.end <= layout.boundary);
      assert.deepEqual(await totals(),baseline);
    }
    assert.deepEqual(errors, []);
    console.log('THS AI v2 checks passed');
  } finally {
    await browser.close();
  }
})().catch(e => { console.error(e); process.exitCode = 1; });
