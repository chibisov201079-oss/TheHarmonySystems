// THS AI v2 • Local command engine + full terminal integrations + optional zero-bill hybrid LLM with auto-fallback.
// The terminal always owns prices, indicators, risk numbers and chart state.
(() => {
  'use strict';
  const $ = (selector, root = document) => root.querySelector(selector);
  const all = (selector, root = document) => [...root.querySelectorAll(selector)];
  const api = window.__THS_RADAR__;
  const terminal = $('#terminal');
  if (!api || !terminal || !$('#tabs')) return;

  const ARGUS_PRO_URL = 'https://raw.githubusercontent.com/chibisov201079-oss/TheHarmonySystems/argus-data/argus-signals.json';
  const LLM_STORE_KEY = 'ths.ai.llm.v1';
  const TTS_STORE_KEY = 'ths.ai.tts.v1';
  const TTS_DEFAULTS = { voiceURI: '', rate: 1.12, pitch: 1.08 };
  const LLM_PRESETS = {
    omniroute: {
      label: 'OmniRoute (локальный шлюз · 0 ₽)',
      url: 'http://localhost:20128/v1/chat/completions',
      model: 'auto',
      key: 'local'
    },
    groq: {
      label: 'Groq Free (без карты)',
      url: 'https://api.groq.com/openai/v1/chat/completions',
      model: 'llama-3.3-70b-versatile',
      key: ''
    },
    gemini: {
      label: 'Google Gemini Flash (Free Tier)',
      url: 'https://generativelanguage.googleapis.com/v1beta/openai/chat/completions',
      model: 'gemini-2.5-flash',
      key: ''
    },
    openrouter: {
      label: 'OpenRouter (:free модели)',
      url: 'https://openrouter.ai/api/v1/chat/completions',
      model: 'meta-llama/llama-3.3-70b-instruct:free',
      key: ''
    },
    custom: {
      label: 'Свой OpenAI-совместимый URL',
      url: '',
      model: '',
      key: ''
    }
  };

  function loadLlmCfg() {
    const def = { enabled: false, preset: 'omniroute', ...LLM_PRESETS.omniroute };
    try {
      const saved = JSON.parse(localStorage.getItem(LLM_STORE_KEY) || 'null');
      if (saved && typeof saved === 'object') {
        const preset = LLM_PRESETS[saved.preset] ? saved.preset : 'omniroute';
        return {
          enabled: !!saved.enabled,
          preset,
          url: typeof saved.url === 'string' ? saved.url : LLM_PRESETS[preset].url,
          model: typeof saved.model === 'string' ? saved.model : LLM_PRESETS[preset].model,
          key: typeof saved.key === 'string' ? saved.key : LLM_PRESETS[preset].key
        };
      }
    } catch {}
    return def;
  }
  function saveLlmCfg() {
    try { localStorage.setItem(LLM_STORE_KEY, JSON.stringify(llmCfg)); } catch {}
  }
  function isAllowedLlmUrl(raw) {
    if (!raw || typeof raw !== 'string') return false;
    try {
      const u = new URL(raw.trim());
      if (u.protocol === 'https:') return true;
      if (u.protocol === 'http:' && (u.hostname === 'localhost' || u.hostname === '127.0.0.1')) return true;
    } catch {}
    return false;
  }
  let llmCfg = loadLlmCfg();

  function loadTtsCfg() {
    try {
      const saved = JSON.parse(localStorage.getItem(TTS_STORE_KEY) || 'null');
      if (saved && typeof saved === 'object') {
        const rate = Number(saved.rate);
        const pitch = Number(saved.pitch);
        return {
          voiceURI: typeof saved.voiceURI === 'string' ? saved.voiceURI : '',
          rate: Number.isFinite(rate) ? Math.min(1.45, Math.max(0.85, rate)) : TTS_DEFAULTS.rate,
          pitch: Number.isFinite(pitch) ? Math.min(1.30, Math.max(0.85, pitch)) : TTS_DEFAULTS.pitch
        };
      }
    } catch {}
    return { ...TTS_DEFAULTS };
  }
  function saveTtsCfg() {
    try { localStorage.setItem(TTS_STORE_KEY, JSON.stringify(ttsCfg)); } catch {}
  }
  let ttsCfg = loadTtsCfg();

  // ---- UI MOUNT ----
  const trigger = document.createElement('button');
  trigger.id = 'askTHS';
  trigger.type = 'button';
  trigger.textContent = '✦ THS AI';
  trigger.setAttribute('aria-controls', 'thsAI');
  trigger.setAttribute('aria-expanded', 'false');
  $('#tabs').append(trigger);

  const pane = document.createElement('section');
  pane.id = 'thsAI';
  pane.hidden = true;
  pane.setAttribute('aria-label', 'THS AI · Ассистент');
  pane.innerHTML = `
    <div class="ai-head">
      <b>✦ THS AI</b><span class="ai-context"></span>
      <span class="ai-mode-badge">Локально</span>
      <button type="button" data-do="settings" title="Настройки ИИ-режима (LLM)" aria-label="Настройки ИИ" aria-expanded="false">⚙</button>
      <button type="button" data-do="voice" aria-label="Озвучивать ответы" title="Озвучивать ответы" aria-pressed="false">Звук</button>
      <button type="button" data-do="close" aria-label="Закрыть помощника">×</button>
    </div>
    <div class="ai-settings" hidden>
      <div class="ai-tts-box">
        <div class="ai-tts-title">🔊 Голос Астры</div>
        <div class="ai-set-row">
          <label for="aiVoiceSel">Голос (автовыбор живого русского голоса)</label>
          <select id="aiVoiceSel" data-voice="uri"></select>
        </div>
        <div class="ai-tts-grid">
          <div class="ai-set-row">
            <label for="aiVoiceRate">Темп: <b data-voice="rateVal">1.12×</b></label>
            <input id="aiVoiceRate" type="range" min="0.85" max="1.45" step="0.01" data-voice="rate">
          </div>
          <div class="ai-set-row">
            <label for="aiVoicePitch">Тон: <b data-voice="pitchVal">1.08</b></label>
            <input id="aiVoicePitch" type="range" min="0.85" max="1.30" step="0.01" data-voice="pitch">
          </div>
        </div>
        <button type="button" class="ai-tts-test" data-voice="test">▶ Проверить голос</button>
      </div>
      <div class="ai-set-sep"></div>
      <label class="ai-set-toggle"><input type="checkbox" data-set="enabled">Гибридный режим (LLM для свободных вопросов)</label>
      <div class="ai-set-row">
        <label for="aiPreset">Провайдер (бесплатные без карты)</label>
        <select id="aiPreset" data-set="preset"></select>
      </div>
      <div class="ai-set-row">
        <label for="aiUrl">OpenAI-совместимый endpoint</label>
        <input id="aiUrl" type="url" data-set="url" autocomplete="off" placeholder="https://.../v1/chat/completions">
      </div>
      <div class="ai-set-row">
        <label for="aiModel">Модель</label>
        <input id="aiModel" type="text" data-set="model" autocomplete="off" placeholder="auto">
      </div>
      <div class="ai-set-row">
        <label for="aiKey">API-ключ (хранится только в браузере)</label>
        <input id="aiKey" type="password" data-set="key" autocomplete="off" placeholder="local или бесплатный ключ">
      </div>
      <p class="ai-set-note">Команды графика выполняются локально (0 токенов). Ключ хранится только в вашем браузере. При лимите (429) или недоступности LLM Астра автоматически отвечает локально.</p>
      <div class="ai-set-actions">
        <button type="button" data-set="save">Сохранить</button>
        <button type="button" data-set="test">Проверить связь</button>
        <button type="button" data-set="reset">Сбросить</button>
      </div>
      <div class="ai-set-msg" role="status"></div>
    </div>
    <div class="ai-log" role="log" aria-live="polite" aria-label="Диалог"></div>
    <div class="ai-tools">
      <button type="button" data-do="undo">↶ Назад</button>
      <button type="button" data-do="clear">Очистить</button>
      <button type="button" data-do="ideas">✧ Идеи</button>
    </div>
    <form>
      <input aria-label="Команда Астре" placeholder="Спроси Астру…" autocomplete="off" maxlength="320">
      <button type="button" data-do="mic" title="Голосовая команда" aria-label="Голосовая команда" aria-pressed="false">
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true">
          <rect x="9" y="2" width="6" height="13" rx="3"/><path d="M5 10v2a7 7 0 0 0 14 0v-2M12 19v3M8 22h8"/>
        </svg>
      </button>
      <button type="submit" aria-label="Отправить">↑</button>
    </form>
    <small class="ai-status" role="status"></small>`;

  const gridHost = $('#terminal > .grid');
  gridHost.prepend(pane);

  const log = $('.ai-log', pane);
  const input = $('form input', pane);
  const status = $('.ai-status', pane);
  const mic = $('[data-do="mic"]', pane);
  const voice = $('[data-do="voice"]', pane);
  const settingsBtn = $('[data-do="settings"]', pane);
  const settingsEl = $('.ai-settings', pane);
  const modeBadge = $('.ai-mode-badge', pane);
  const setPreset = $('[data-set="preset"]', settingsEl);
  const setEnabled = $('[data-set="enabled"]', settingsEl);
  const setUrl = $('[data-set="url"]', settingsEl);
  const setModel = $('[data-set="model"]', settingsEl);
  const setKey = $('[data-set="key"]', settingsEl);
  const setMsg = $('.ai-set-msg', settingsEl);
  const voiceSel = $('[data-voice="uri"]', settingsEl);
  const voiceRate = $('[data-voice="rate"]', settingsEl);
  const voicePitch = $('[data-voice="pitch"]', settingsEl);
  const voiceRateVal = $('[data-voice="rateVal"]', settingsEl);
  const voicePitchVal = $('[data-voice="pitchVal"]', settingsEl);
  const voiceTestBtn = $('[data-voice="test"]', settingsEl);

  for (const [id, info] of Object.entries(LLM_PRESETS)) {
    setPreset.add(new Option(info.label, id));
  }
  function syncSettingsUI() {
    setEnabled.checked = llmCfg.enabled;
    setPreset.value = llmCfg.preset;
    setUrl.value = llmCfg.url;
    setModel.value = llmCfg.model;
    setKey.value = llmCfg.key;
    const hybrid = llmCfg.enabled && isAllowedLlmUrl(llmCfg.url);
    modeBadge.textContent = hybrid ? 'Гибрид' : 'Локально';
    modeBadge.classList.toggle('is-hybrid', hybrid);
  }
  syncSettingsUI();

  // ---- VOICE & SPEECH NORMALIZER ----
  const recognition = window.SpeechRecognition || window.webkitSpeechRecognition;
  const synth = window.speechSynthesis;
  const hint = recognition ? 'Голос может обрабатываться сервисом браузера.' : 'Голосовой ввод недоступен. Введите команду.';
  status.textContent = hint;
  mic.disabled = !recognition;
  voice.disabled = !synth;
  if (voiceTestBtn) voiceTestBtn.disabled = !synth;
  let listening, speaking = false;
  try { speaking = !!synth && localStorage.getItem('ths.ai.voice') === '1'; } catch {}
  voice.setAttribute('aria-pressed', speaking);

  function ruVoiceScore(v) {
    const name = String(v?.name || '').toLowerCase();
    const lang = String(v?.lang || '').toLowerCase();
    let score = 0;
    if (/svetlana/.test(name) && /(natural|online)/.test(name)) score += 100;
    else if (/dariya/.test(name) && /(natural|online)/.test(name)) score += 95;
    else if (/dmitry/.test(name) && /(natural|online)/.test(name)) score += 90;
    else if (/(natural|online)/.test(name) && /^ru/.test(lang)) score += 88;
    else if (/google/.test(name) && (/(русск|russian)/.test(name) || /^ru/.test(lang))) score += 85;
    else if (/(neural|natural|enhanced)/.test(name)) score += 60;
    else if (/(milena|katya|yuri)/.test(name)) score += 40;
    if (/irina|pavel/.test(name) && !/(natural|online)/.test(name)) score -= 30;
    if (lang === 'ru-ru') score += 5;
    return score;
  }

  function getRussianVoices() {
    if (!synth || typeof synth.getVoices !== 'function') return [];
    const list = synth.getVoices() || [];
    return list
      .filter(v => /^ru(-|_|$)/i.test(v.lang || '') || /(russian|русск|svetlana|dariya|irina|pavel|dmitry|milena|katya)/i.test(v.name || ''))
      .sort((a, b) => ruVoiceScore(b) - ruVoiceScore(a));
  }

  function resolveVoice() {
    const ru = getRussianVoices();
    if (!ru.length) return null;
    if (ttsCfg.voiceURI) {
      const exact = ru.find(v => v.voiceURI === ttsCfg.voiceURI);
      if (exact) return exact;
    }
    return ru[0];
  }

  function populateVoiceUI() {
    if (!voiceSel) return;
    const ru = getRussianVoices();
    const prev = ttsCfg.voiceURI;
    voiceSel.replaceChildren();
    const autoName = ru[0] ? `Авто (${ru[0].name.replace(/^Microsoft\s+/i, '').replace(/\s*-\s*Russian.*$/i, '')})` : 'Авто (лучший русский голос)';
    voiceSel.add(new Option(autoName, ''));
    for (const v of ru) {
      const short = v.name.replace(/^Microsoft\s+/i, '').replace(/\s*-\s*Russian.*$/i, '');
      const tag = /(natural|online)/i.test(v.name) ? ' · Natural' : /google/i.test(v.name) ? ' · Google' : '';
      voiceSel.add(new Option(`${short}${tag}`, v.voiceURI));
    }
    voiceSel.value = ru.some(v => v.voiceURI === prev) ? prev : '';
    voiceRate.value = String(ttsCfg.rate);
    voicePitch.value = String(ttsCfg.pitch);
    voiceRateVal.textContent = `${ttsCfg.rate.toFixed(2)}×`;
    voicePitchVal.textContent = `${ttsCfg.pitch.toFixed(2)}`;
  }

  function cleanForSpeech(raw) {
    let s = String(raw || '');
    // Replace middle-dot separators (U+00B7, U+2022) so Windows TTS never reads "умножить на"
    s = s.replace(/\s*[·•]\s*/g, ', ');
    // Replace arrows, math symbols and UI glyphs
    s = s.replace(/\s*→\s*|\s*->\s*/g, ' к ')
      .replace(/≥/g, ' не менее ')
      .replace(/≤/g, ' не более ')
      .replace(/±/g, ' плюс-минус ')
      .replace(/×/g, ' на ')
      .replace(/(\d)\s*[—–]\s*(\d)/g, '$1 до $2')
      .replace(/\s*[—–]\s*/g, ', ')
      .replace(/[|]/g, ', ')
      .replace(/[✦✧▭⚖◇⚡↗↘↙↖△≋◫⌖◉⟁↕▮∿〰≍▤‹›✓✕↻◷🔔🧮🪜▲▼►◄◆■□●○]/g, ' ')
      .replace(/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/gu, ' ');
    // Expand common trading timeframes and abbreviations (Cyrillic-safe boundaries)
    const exp = (word) => (_, pre) => pre + word;
    s = s.replace(/(^|[\s,(])15[mм](?=[\s.,;:!?)]|$)/gi, exp('15 минут'))
      .replace(/(^|[\s,(])48[hч](?=[\s.,;:!?)]|$)/gi, exp('48 часов'))
      .replace(/(^|[\s,(])24[hч](?=[\s.,;:!?)]|$)/gi, exp('24 часа'))
      .replace(/(^|[\s,(])4[hч](?=[\s.,;:!?)]|$)/gi, exp('4 часа'))
      .replace(/(^|[\s,(])1[hч](?=[\s.,;:!?)]|$)/gi, exp('1 час'))
      .replace(/(^|[\s,(])1[dд](?=[\s.,;:!?)]|$)/gi, exp('1 день'))
      .replace(/\bUTC\b/gi, 'ю ти си')
      .replace(/\bARGUS\s+PRO\b/gi, 'Аргус Про')
      .replace(/\bARGUS\b/gi, 'Аргус')
      .replace(/\bTHS\b/gi, 'Ти Эйч Эс')
      .replace(/\bMAGNET\b/gi, 'Магнет')
      .replace(/\bADX\b/gi, 'а дэ икс')
      .replace(/\bATR\b/gi, 'а тэ эр')
      .replace(/\bCVD\b/gi, 'си ви ди')
      .replace(/\bVWAP\b/gi, 'ви вап')
      .replace(/\bEMA\b/gi, 'е эм а')
      .replace(/\bBSL\b/gi, 'би эс эл')
      .replace(/\bSSL\b/gi, 'эс эс эл')
      .replace(/\bSL\s*\/\s*TP\b/gi, 'стоп и тейк')
      .replace(/\bSL\b/g, 'стоп')
      .replace(/\bTP\b/g, 'тейк')
      .replace(/\bL2\b/gi, 'эль два')
      .replace(/\bOI\b/gi, 'открытый интерес')
      .replace(/(^|[\s,(])ОИ(?=[\s.,;:!?)]|$)/gi, exp('открытый интерес'))
      .replace(/(^|[\s,(])св\.(?=[\s.,;:!?)]|$)/gi, exp('свечей'))
      .replace(/(^|[\s,(])млн(?=[\s.,;:!?)]|$)/gi, exp('миллионов'))
      .replace(/(^|[\s,(])млрд(?=[\s.,;:!?)]|$)/gi, exp('миллиардов'))
      .replace(/(^|[\s,(])тыс(?=[\s.,;:!?)]|$)/gi, exp('тысяч'));
    // Clean punctuation artifacts
    s = s.replace(/\s*\n+\s*/g, '. ')
      .replace(/,\s*,+/g, ', ')
      .replace(/\.\s*\./g, '.')
      .replace(/,\s*\./g, '.')
      .replace(/\s{2,}/g, ' ')
      .replace(/^[\s,.:;]+|[\s,]+$/g, '')
      .trim();
    return s;
  }

  populateVoiceUI();
  if (synth) {
    if (typeof synth.addEventListener === 'function') synth.addEventListener('voiceschanged', populateVoiceUI);
    else synth.onvoiceschanged = populateVoiceUI;
  }

  if (voiceSel) {
    voiceSel.addEventListener('change', () => {
      ttsCfg.voiceURI = voiceSel.value;
      saveTtsCfg();
    });
  }
  if (voiceRate) {
    voiceRate.addEventListener('input', () => {
      ttsCfg.rate = Number(voiceRate.value) || TTS_DEFAULTS.rate;
      voiceRateVal.textContent = `${ttsCfg.rate.toFixed(2)}×`;
      saveTtsCfg();
    });
  }
  if (voicePitch) {
    voicePitch.addEventListener('input', () => {
      ttsCfg.pitch = Number(voicePitch.value) || TTS_DEFAULTS.pitch;
      voicePitchVal.textContent = `${ttsCfg.pitch.toFixed(2)}`;
      saveTtsCfg();
    });
  }

  function silence() { synth?.cancel(); }
  function speak(text, force = false) {
    if (!synth || (!speaking && !force) || !text) return;
    const cleaned = cleanForSpeech(text);
    if (!cleaned) return;
    silence();
    const utterance = new SpeechSynthesisUtterance(cleaned);
    utterance.lang = 'ru-RU';
    const picked = resolveVoice();
    if (picked) utterance.voice = picked;
    utterance.rate = ttsCfg.rate;
    utterance.pitch = ttsCfg.pitch;
    utterance.onerror = e => {
      if (!['interrupted', 'canceled'].includes(e.error)) status.textContent = 'Браузер не смог озвучить ответ.';
    };
    synth.speak(utterance);
  }
  if (voiceTestBtn) {
    voiceTestBtn.addEventListener('click', () => {
      speak('THS · BTC · 4h · UTC · OI · ADX 24. Голос Астры звучит живо и без лишних символов!', true);
    });
  }
  window.__THS_AI_CLEAN_SPEECH__ = cleanForSpeech;
  function message(text, user = false, isLlm = false) {
    const item = document.createElement('div');
    item.className = user ? 'ai-user' : ('ai-reply' + (isLlm ? ' is-llm' : ''));
    item.textContent = text;
    log.append(item);
    while (log.children.length > 60) log.firstElementChild.remove();
    log.scrollTop = log.scrollHeight;
    return item;
  }
  function reply(text, choices = [], compact = false, aloud = true, isLlm = false) {
    const item = message(text, false, isLlm);
    if (choices.length) {
      const box = document.createElement('div');
      box.className = compact ? 'ai-choices compact' : 'ai-choices';
      for (const [label, command] of choices) {
        const button = document.createElement('button');
        button.type = 'button';
        button.textContent = label;
        button.dataset.command = command;
        box.append(button);
      }
      item.append(box);
    }
    log.scrollTop = Math.max(0, item.offsetTop - 6);
    if (aloud) speak(text);
  }
  function ideas() {
    reply('Я Астра. Управляю графиком, читаю модули THS и сканеры ARGUS. Попробуйте «BTC 4h» или «Открой эфир на 4 часах и сделай обзор».', [
      ['✦ Полный разбор', 'Полный разбор'],
      ['▭ Флэт', 'Что по флэту?'],
      ['⚖ Фандинг и OI', 'Что с фандингом?'],
      ['◇ Баланс MAGNET', 'Баланс MAGNET'],
      ['⚡ Сигналы ARGUS', 'Сигналы ARGUS'],
      ['↗ Риск сквиза', 'Где риск сквиза?'],
      ['🪜 Лесенка хода', 'Лесенка хода'],
      ['△ Вектор THS', 'Куда направлен вектор?'],
      ['≋ Все слои', 'Слои'],
      ['◫ Системы THS', 'Системы']
    ], true, false);
  }

  // ---- FORMATTERS ----
  const fmtUsdShort = n => {
    const a = Math.abs(Number(n) || 0);
    if (a >= 1e9) return '$' + (a / 1e9).toFixed(2).replace('.', ',') + ' млрд';
    if (a >= 1e6) return '$' + (a / 1e6).toFixed(a >= 100e6 ? 0 : 1).replace('.', ',') + ' млн';
    if (a >= 1e3) return '$' + Math.round(a / 1e3) + ' тыс';
    return '$' + Math.round(a);
  };
  const fmtAmountRu = n => Math.round(n).toLocaleString('ru-RU') + ' $';
  const fmtPct = (n, d = 1) => Number.isFinite(n) ? (n > 0 ? '+' : n < 0 ? '−' : '') + Math.abs(n).toFixed(d).replace('.', ',') + '%' : '—';
  const fmtPx = n => Number.isFinite(n) ? api.fmt(Number(n.toPrecision(6))) : '—';

  // ---- CONTROLS & SYNONYMS ----
  const synonyms = {
    sr: 'уровень|уровней|уровни 20|уровни поддержки',
    day: 'вчерашние уровни|вчера|вчера utc',
    thsP4DailyOpen: 'открытие|открытия дня|точки открытия',
    thsProUnfilled: 'ди опен|незакрытые d open|незакрытые ди опен',
    thsProPivots: 'пивот|пивоты',
    bos: 'бос|чоч|bos|choch',
    liq: 'бсл|ссл|bsl|ssl|зоны bsl ssl',
    sweep: 'снос|снятие ликвидности|свип',
    events: 'возвраты|пробои|пробои и возвраты',
    thsP5Flat: 'флэт|флет|флеты|флэты|боковик|флэт боковик',
    thsP5SRZones: 'поддержка и сопротивление|зоны sr|зоны s r',
    thsP5HtfImpulse: 'импульсы|импульсы старшего тф',
    thsP6LiqHeatmap: 'карта|тепловая карта|карта ликвидаций|хитмап|heatmap',
    thsP6LiqZones: 'зоны ликвидаций|зоны магнет|магнет зоны',
    thsP6LiqProfile: 'профиль ликвидаций',
    thsP4Ladder: 'лесенка|лесенка хода|цели|баланс|ход',
    thsP7Vector: 'вектор тхс|вектор ths|вектор',
    thsP4Sltp: 'стоп и тейк|стопы|сл тп|sl tp|риск уровни|расчетные sl tp',
    thsP4Surge: 'размах|сверхволатильность|всплеск',
    thsProCone: 'конус|конус сигма|конус 1σ 2σ',
    thsP4CursorDelta: 'курсор|зона до курсора|линейка',
    mtf: 'мтф|harmony mtf lite',
    thsP4BottomDeck: 'нижняя панель',
    vol: 'объемы|объем',
    flow: 'cvd|дельта|свд|cvd δ binance',
    vwap: 'вивап|ввап|ви вап|vwap 20',
    bb: 'боллинджер|полосы боллинджера|бб|боллинджер 20 2σ',
    turtle: 'черепаха|черепаху|turtle|тертл',
    apexCore: 'апекс|апекс кор|apex',
    apexExec: 'апекс исполнение|апекс экзекьюшн|apex execution',
    smartFlow: 'смарт флоу|смартфлоу|smart flow',
    trinity: 'тринити|гармония|trinity'
  };
  const norm = s => String(s || '').toLowerCase().replaceAll('ё', 'е').replace(/[^а-яa-z0-9σ]+/g, ' ').trim();

  function controls() {
    const layers = all('#options label.u2-layer-tile').map(label => {
      const cb = $('input[type=checkbox]', label);
      return {
        id: cb.id,
        name: $('.u2-lt-title', label).textContent,
        description: label.title,
        on: () => cb.checked,
        set(value) {
          if (cb.checked === value) return;
          cb.checked = value;
          cb.dispatchEvent(new Event('change', { bubbles: true }));
        }
      };
    });
    const systems = all('#u2IndPane [data-ind]').map(card => ({
      id: card.dataset.ind,
      name: $('.u2-ind-title', card).textContent,
      system: true,
      description: $('.u2-ind-desc', card).textContent,
      hud: () => all('.u2-ind-kv, .u2-ind-note', card).map(row => [...row.children].map(x => x.textContent).join(' ') || row.textContent).join(' · '),
      on: () => card.classList.contains('is-on'),
      set(value) { if (this.on() !== value) $('.u2-ind-toggle', card).click(); }
    }));
    return [...layers, ...systems];
  }

  const groups = [
    ['Ложный пробой', ['sweep', 'events']],
    ['Структура SMC', ['bos', 'liq']],
    ['Объём и ход', ['vol', 'thsP4Ladder']],
    ['Магнет', ['thsP6LiqZones', 'thsP6LiqHeatmap', 'thsP6LiqProfile']]
  ];
  const undo = [];
  function remember(list) {
    const { coin, tf } = api.getState();
    undo.push({ coin, tf, enabled: list.filter(x => x.on()).map(x => x.id) });
    if (undo.length > 15) undo.shift();
  }
  function ensureChartVisible() {
    if (terminal.hidden) {
      $('#chartTab')?.click();
    }
  }
  function navigate(coin, tf) {
    if (coin || tf) ensureChartVisible();
    const select = $('#coin');
    if (coin && select) {
      if (![...select.options].some(o => o.value === coin)) select.add(new Option(coin + ' / USD', coin));
      if (coin !== api.getState().coin) {
        select.value = coin;
        select.dispatchEvent(new Event('change', { bubbles: true }));
      }
    }
    if (tf && tf !== api.getState().tf) $('#periods [data-t="' + tf + '"]')?.click();
    updateContext();
  }
  function waitForPaint(targetCoin, targetTf, timeoutMs = 5000) {
    const st = api.getState();
    if ((!targetCoin || st.coin === targetCoin) && (!targetTf || st.tf === targetTf) && st.data?.last && st.bars.length) {
      return Promise.resolve(true);
    }
    return new Promise(resolve => {
      let done = false;
      const finish = ok => {
        if (done) return;
        done = true;
        clearTimeout(timer);
        window.removeEventListener('ths:painted', onPaint);
        resolve(ok);
      };
      const onPaint = () => {
        const s = api.getState();
        if ((!targetCoin || s.coin === targetCoin) && (!targetTf || s.tf === targetTf) && s.data?.last) {
          finish(true);
        }
      };
      const timer = setTimeout(() => finish(false), timeoutMs);
      window.addEventListener('ths:painted', onPaint);
    });
  }
  function updateContext() {
    const { coin, tf } = api.getState();
    $('.ai-context', pane).textContent = coin + ' · ' + tf.toUpperCase() + (reminder ? ' ◷' : '');
    $('[data-do="undo"]', pane).disabled = !undo.length;
  }

  const coins = {
    биткоин: 'BTC', биткоина: 'BTC', биток: 'BTC', бтк: 'BTC', бтц: 'BTC', btc: 'BTC',
    эфир: 'ETH', эфириум: 'ETH', эфира: 'ETH', етх: 'ETH', eth: 'ETH',
    солана: 'SOL', солану: 'SOL', соланы: 'SOL', сол: 'SOL', sol: 'SOL',
    хайп: 'HYPE', hyperliquid: 'HYPE',
    рипл: 'XRP', иксрп: 'XRP',
    бнб: 'BNB', бинанс: 'BNB',
    доги: 'DOGE', дог: 'DOGE', додж: 'DOGE',
    ада: 'ADA', кардано: 'ADA',
    авакс: 'AVAX', аваланг: 'AVAX',
    линк: 'LINK', чейнлинк: 'LINK',
    лайткоин: 'LTC', лайт: 'LTC',
    биткоинкэш: 'BCH', бчх: 'BCH',
    дот: 'DOT', полкадот: 'DOT',
    суи: 'SUI',
    ааве: 'AAVE', аве: 'AAVE',
    ниар: 'NEAR', неар: 'NEAR',
    атом: 'ATOM', космос: 'ATOM',
    юни: 'UNI', унисвап: 'UNI',
    инж: 'INJ', инжектив: 'INJ',
    трх: 'TRX', трон: 'TRX',
    пендл: 'PENDLE',
    тон: 'TON', тонкоин: 'TON',
    пепе: 'PEPE',
    арб: 'ARB', арбитрум: 'ARB',
    оп: 'OP', оптимизм: 'OP',
    виф: 'WIF',
    апт: 'APT', аптос: 'APT'
  };
  const frames = [
    ['15m', /^(15|пятнадцать) *(м|m|минут|мин)$/],
    ['1h', /^(час|часовик|часовике|часовой|(1|один) *(час|ч|h))$/],
    ['4h', /^((4|четыре|четырех) *(ч|h|часа|часах|часовой)|четырехчасовик)$/],
    ['1d', /^(день|дневка|дневку|дневной|сутки|1 *(д|d|день))$/]
  ];
  const FILLER_WORDS = new Set(['и', 'на', 'а', 'теперь', 'график', 'монету', 'монета', 'таймфрейм', 'тф', 'пожалуйста', 'поставь', 'включи', 'открой', 'покажи', 'переключи', 'перейди', 'добавь', 'оставь', 'только', 'убери', 'выключи', 'скрой', 'отключи', 'сделай']);

  function resolveTicker(word, tickers) {
    const alias = coins[word]?.toLowerCase() || word;
    if (tickers.has(alias)) return tickers.get(alias);
    // Also accept known coins in Russian dictionary even if not yet listed in #coin
    if (coins[word] && api.getState().scan?.rows?.[coins[word]]) return coins[word];
    return null;
  }

  function parse(text, list) {
    // Match complete phrases, longest first. Never toggle on partial text or an unknown ticker.
    const dict = [];
    for (const x of list) {
      const aliases = [x.name, ...(synonyms[x.id] || '').split('|')];
      if (x.id.startsWith('ema')) aliases.push(x.id, 'ема ' + x.id.slice(3), 'ема' + x.id.slice(3));
      for (const name of aliases) if (name) dict.push([norm(name), [x.id]]);
    }
    for (const [name, ids] of groups) dict.push([norm(name), ids]);
    dict.push(
      ['magnet', groups[3][1]],
      ['системы', list.filter(x => x.system).map(x => x.id)],
      ['все слои', list.filter(x => !x.system).map(x => x.id)],
      ['слои', list.filter(x => !x.system).map(x => x.id)]
    );
    const tickers = new Map(all('#coin option').map(o => [norm(o.value), o.value]));
    const words = text.split(' ').filter(Boolean);
    const targets = new Set();
    let coin, tf;
    for (let n = 0; n < words.length;) {
      if (FILLER_WORDS.has(words[n])) { n++; continue; }
      let end = words.length;
      for (; end > n; end--) {
        const part = words.slice(n, end).join(' ');
        const frame = frames.find(([, test]) => test.test(part));
        const item = dict.find(([key]) => key === part);
        const tk = (!coin && end === n + 1) ? resolveTicker(part, tickers) : null;
        if (frame && !tf) tf = frame[0];
        else if (item && item[1].length) item[1].forEach(id => targets.add(id));
        else if (tk) coin = tk;
        else continue;
        break;
      }
      if (end === n) return null;
      n = end;
    }
    const chosen = list.filter(x => targets.has(x.id));
    return chosen.length === targets.size && (coin || tf || chosen.length) ? { coin, tf, chosen } : null;
  }

  // Extract leading navigation prefix for compound commands like "открой эфир 4ч и сделай обзор"
  function splitNavAndQuery(q) {
    const words = q.split(' ').filter(Boolean);
    if (words.length < 2) return null;
    const tickers = new Map(all('#coin option').map(o => [norm(o.value), o.value]));
    let i = 0;
    let coin = null;
    let tf = null;
    while (i < words.length && i < 6) {
      const w = words[i];
      if (['открой', 'покажи', 'переключи', 'перейди', 'на', 'график', 'монету', 'монета', 'тф', 'таймфрейм'].includes(w)) {
        i++;
        continue;
      }
      let matched = false;
      for (let len = Math.min(3, words.length - i); len >= 1; len--) {
        const part = words.slice(i, i + len).join(' ');
        const fr = frames.find(([, test]) => test.test(part));
        if (fr && !tf) { tf = fr[0]; i += len; matched = true; break; }
        if (len === 1 && !coin) {
          const tk = resolveTicker(part, tickers);
          if (tk) { coin = tk; i += 1; matched = true; break; }
        }
      }
      if (!matched) break;
    }
    if (!coin && !tf) return null;
    while (i < words.length && ['и', 'а', 'потом', 'затем', 'сделай', 'дай'].includes(words[i])) i++;
    const tail = words.slice(i).join(' ').trim();
    if (!tail) return null;
    return { coin, tf, tail };
  }

  // ---- DATA MODULES (5 INTEGRATIONS) ----
  let reminder;
  function stopReminder() {
    clearInterval(reminder);
    reminder = null;
    updateContext();
  }

  function getFreshMagnet(state) {
    const { bars, tf, periods } = state;
    const fresh = bars.length && Date.now() / 1000 - bars.at(-1).time < (periods[tf] || 3600) + 90;
    if (!fresh) return null;
    try { return window.__THS_P6_MAGNET__?.computeForState(state) || null; } catch { return null; }
  }

  function magnet() {
    const state = api.getState();
    const { coin, tf } = state;
    const model = getFreshMagnet(state);
    let summary = 'Нет свежей оценки MAGNET.';
    if (model && Number.isFinite(model.totalLongs) && Number.isFinite(model.totalShorts)) {
      const tot = model.totalLongs + model.totalShorts;
      const domPct = tot > 0 ? Math.round((Math.max(model.totalLongs, model.totalShorts) / tot) * 100) : 50;
      const domSide = model.totalLongs >= model.totalShorts ? 'лонгов' : 'шортов';
      const parts = [
        `Расчёт MAGNET в пределах ±10% от цены. Лонги ${fmtAmountRu(model.totalLongs)}, шорты ${fmtAmountRu(model.totalShorts)} (перевес ${domSide} ${domPct}%).`
      ];
      const topS = Array.isArray(model.shorts) ? model.shorts.slice(0, 2) : [];
      const topL = Array.isArray(model.longs) ? model.longs.slice(0, 2) : [];
      const statusRu = s => s === 'grow' ? ' · растёт' : s === 'melt' ? ' · тает' : s === 'new' ? ' · новая' : '';
      if (topS.length) {
        parts.push('▲ Выше (шорты): ' + topS.map(z => `${fmtPx(z.price)} (${fmtUsdShort(z.usd)}, ${fmtPct(z.distPct)}${statusRu(z.status)})`).join('; '));
      }
      if (topL.length) {
        parts.push('▼ Ниже (лонги): ' + topL.map(z => `${fmtPx(z.price)} (${fmtUsdShort(z.usd)}, ${fmtPct(z.distPct)}${statusRu(z.status)})`).join('; '));
      }
      if (model.flow48h && Number.isFinite(model.flow48h.firstShortPct) && Number.isFinite(model.flow48h.lastShortPct)) {
        const dShort = model.flow48h.lastShortPct - model.flow48h.firstShortPct;
        if (Math.abs(dShort) >= 2) {
          parts.push(`Сдвиг за 48ч: доля шортов ${model.flow48h.firstShortPct}% → ${model.flow48h.lastShortPct}%.`);
        }
      }
      parts.push('Это оценка зон, а не прошедшие ликвидации.');
      summary = parts.join('\n');
    }
    reply(coin + ' · ' + tf + '. ' + summary, [
      ['Показать зоны', 'Зоны'], ['Показать профиль', 'Профиль'], ['Пики MAGNET', 'Покажи пять крупнейших скоплений'],
      ...(reminder ? [['Остановить сводки', 'Останови сводки']] :
        [5, 15, 30].map(n => ['Сводка каждые ' + n + ' мин', 'Сводка каждые ' + n + ' минут']))
    ]);
  }

  function flatSummary() {
    const p8 = window.__THS_P8_FLAT__;
    const { coin, tf } = api.getState();
    const cb = $('#thsP5Flat');
    const model = p8?.getModel?.();
    if (!model) {
      if (cb && !cb.checked) {
        return reply(`${coin} · ${tf}. Слой «Флэт · боковик» сейчас выключен — включите его для расчёта зон.`, [
          ['▭ Показать флэт', 'Включи Флэт · боковик']
        ]);
      }
      return reply(`${coin} · ${tf}. Данных для расчёта флэта пока недостаточно.`);
    }
    const a = model.analytics || {};
    if (model.activeFlat) {
      const f = model.activeFlat;
      const hors = (a.horizons || []).slice(0, 2).map(h => `${h.label}: ${h.pct}%`).join(', ');
      const lines = [
        `${coin} · ${tf} · активный флэт [${f.badge}] · ${f.durText || (f.len + ' св.')}.`,
        `Границы: ${fmtPx(f.lo)} — ${fmtPx(f.hi)} (ширина ${fmtPct(f.widthPct, 2, false)}). Цена: ${Math.round(a.posPct || 50)}% (${a.posLabel || 'внутри'}).`
      ];
      if (Number.isFinite(a.touchUp1d) && Number.isFinite(a.touchDn1d)) {
        lines.push(`Шанс касания за сутки: верх ${a.touchUp1d}%, низ ${a.touchDn1d}%.`);
      }
      if (hors) lines.push(`Удержится ещё: ${hors}.`);
      if (a.shortsAboveUsd || a.longsBelowUsd) {
        lines.push(`MAGNET за краями: ▲ ${fmtUsdShort(a.shortsAboveUsd)} шортов, ▼ ${fmtUsdShort(a.longsBelowUsd)} лонгов.`);
      }
      lines.push('Снятие границ без подтверждения не гарантирует разворот.');
      return reply(lines.join('\n'), [
        ['▭ Показать флэт', 'Включи Флэт · боковик'],
        ['🔔 Алерт на выход', 'Алерт флэта'],
        ['‹ Прошлый флэт', 'Прошлый флэт'],
        ['◇ Баланс MAGNET', 'Баланс MAGNET']
      ]);
    }
    const last = model.pastFlats?.at(-1);
    const lines = [`${coin} · ${tf}. Сейчас цена вне активного флэта.`];
    if (last) lines.push(`Последний флэт: ${fmtPx(last.lo)} — ${fmtPx(last.hi)} (${last.durText || (last.len + ' св.')}, ${last.label}).`);
    if (a.totalPast > 0) lines.push(`История: ${a.totalPast} прошлых флэтов, ложных первых выходов — ${a.falseFirstCount}.`);
    reply(lines.join('\n'), [
      ['▭ Показать флэт', 'Включи Флэт · боковик'],
      ['‹ Прошлый флэт', 'Прошлый флэт']
    ]);
  }

  function flatStep(dir) {
    const p8 = window.__THS_P8_FLAT__;
    const cb = $('#thsP5Flat');
    if (cb && !cb.checked) {
      cb.checked = true;
      cb.dispatchEvent(new Event('change', { bubbles: true }));
    }
    if (!p8 || typeof p8.stepFlat !== 'function') return reply('Модуль флэтов ещё не загружен.');
    p8.stepFlat(dir);
    reply(dir < 0 ? 'Перешла к предыдущему флэту.' : 'Перешла к следующему флэту.', [
      ['‹ Прошлый флэт', 'Прошлый флэт'], ['Следующий флэт ›', 'Следующий флэт'], ['Сбрось фокус', 'Сбрось фокус флэта']
    ]);
  }

  function flatAlert() {
    const cb = $('#thsP5Flat');
    if (cb && !cb.checked) {
      cb.checked = true;
      cb.dispatchEvent(new Event('change', { bubbles: true }));
    }
    const tryClick = () => {
      const btn = $('.ths-p8-alert-btn');
      if (!btn) return reply('Кнопка алерта доступна, когда на паре есть активный или недавний флэт. Проверьте график через пару секунд.');
      const wasArmed = btn.classList.contains('is-armed');
      btn.click();
      reply(wasArmed ? 'Алерт на выход из флэта снят.' : 'Алерт на выход из флэта включён для текущей пары и ТФ.');
    };
    if ($('.ths-p8-alert-btn')) tryClick();
    else setTimeout(tryClick, 180);
  }

  function derivativesSummary() {
    const { coin, deriv, scan } = api.getState();
    const lines = [`${coin} · Деривативы:`];
    if (deriv) {
      lines.push(`Фандинг: ${deriv.rate}/ч` + (deriv.f > 0 ? ' (лонги платят шортам).' : deriv.f < 0 ? ' (шорты платят лонгам).' : ' (около нуля).'));
      if (Number.isFinite(deriv.oiUsd)) lines.push(`OI: ${fmtUsdShort(deriv.oiUsd)}` + (Number.isFinite(deriv.dayNtlVlm) ? ` · Оборот 24ч: ${fmtUsdShort(deriv.dayNtlVlm)}` : '') + (deriv.maxLeverage ? ` · макс. плечо ${deriv.maxLeverage}x` : ''));
    } else {
      lines.push('Нет свежих данных фандинга и OI Hyperliquid.');
    }
    const row = scan?.rows?.[coin];
    if (row?.changes) {
      const chParts = ['1', '4', '24'].map(h => {
        const c = row.changes[h];
        return c ? `${h}ч: OI ${fmtPct(c[1], 1)}, цена ${fmtPct(c[0], 1)}` : null;
      }).filter(Boolean);
      if (chParts.length) lines.push('Динамика · ' + chParts.join(' | '));
    }
    const obRow = all('.ths-ob-row > *').map(e => e.textContent.trim()).filter(Boolean).join(' · ') || $('.ths-ob-row')?.textContent?.trim();
    const obNote = $('.ths-p2-card .ths-p2-note')?.textContent?.trim();
    if (obRow && !obRow.includes('—')) lines.push('Стакан L2: ' + obRow.replace(/\s+/g, ' '));
    else if (obNote && !obNote.includes('Загрузка')) lines.push('Стакан L2: ' + obNote);
    lines.push('По одной ставке нельзя определить направление цены.');
    reply(lines.join('\n'), [
      ['Сравнить 3 биржи', 'Сравнить 3 биржи'],
      ['◇ Баланс MAGNET', 'Баланс MAGNET'],
      ['↗ Риск сквиза', 'Где риск сквиза?']
    ]);
  }

  function compareVenues() {
    const btn = $('#compare');
    if (!btn) return reply('Кнопка сравнения бирж не найдена.');
    btn.click();
    reply('Запрашиваю фандинг за 24ч с Hyperliquid, Binance и WEEX…', [], false, false);
    let tries = 0;
    const poll = setInterval(() => {
      tries++;
      const venuesEl = $('#venues');
      const txt = venuesEl?.innerText?.trim() || '';
      if (!btn.disabled && txt && !txt.includes('Загрузка')) {
        clearInterval(poll);
        reply('Фандинг 24ч · 3 биржи:\n' + txt.split('\n').slice(0, 3).join('\n'));
      } else if (tries >= 26) {
        clearInterval(poll);
        reply('Не удалось получить сравнение 3 бирж за отведённое время.');
      }
    }, 500);
  }

  function ladderSummary() {
    const { coin, tf, bars, data } = api.getState();
    const p4 = window.__THS_P4_STATE__;
    const lad = p4?.computeLadder?.(bars, data);
    if (!lad) return reply(`${coin} · ${tf}. Недостаточно свечей для расчёта «Лесенки хода».`);
    const dirTxt = lad.activeDir > 0 ? '▲ Рост' : '▼ Снижение';
    const levels = (lad.levels || []).map(l => `${l.tag}: ${fmtPx(l.price)} (${l.reachPct}%${l.hit ? ' ✓' : ''})`).join('\n');
    reply([
      `${coin} · ${tf} · Лесенка хода (выборка n=${lad.sample}): ${dirTxt} с ${fmtPx(lad.basePx)}.`,
      levels,
      `↺ Отбой / отмена: ${fmtPx(lad.invPx)} (риск срыва ~${lad.failPct}%).`,
      'Расчётные ориентиры, не гарантия хода.'
    ].join('\n'), [
      ['🪜 Показать лесенку', 'Включи Лесенка хода'],
      ['🎯 Расчётные SL/TP', 'Расчётные SL/TP']
    ]);
  }

  function sltpSummary() {
    const { coin, tf, bars, data } = api.getState();
    const p4 = window.__THS_P4_STATE__;
    const s = p4?.computeSltp?.(bars, data) || p4?.getSltp?.();
    if (!s) return reply(`${coin} · ${tf}. Недостаточно свечей для расчёта SL/TP.`);
    reply([
      `${coin} · ${tf} · Расчётные ориентиры SL/TP:`,
      `Лонг: TP ${fmtPx(s.tpLong)} · SL ${fmtPx(s.slLong)}`,
      `Шорт: TP ${fmtPx(s.tpShort)} · SL ${fmtPx(s.slShort)}`,
      'Уровни зависят от текущей структуры. Риск — 1–2% от депозита, не финсовет.'
    ].join('\n'), [
      ['🎯 Показать SL/TP', 'Включи SL / TP'],
      ['🧮 Калькулятор риска', 'Риск калькулятор']
    ]);
  }

  // ---- SCANNERS: ARGUS LITE & ARGUS PRO ----
  function argusLiteQuery(mode) {
    const scan = api.getState().scan;
    if (!scan || !scan.rows) return reply('Снимок ARGUS Lite ещё не загружен. Откройте вкладку ARGUS или подождите минуту.');
    const ageMin = Math.round((Date.now() / 1000 - scan.time) / 60);
    if (ageMin > 75) return reply(`Снимок ARGUS Lite устарел (${ageMin} мин). Нажмите «Обновить обзор» на вкладке ARGUS.`);
    const win = scan.minutes?.['1'] ? '1' : scan.minutes?.['4'] ? '4' : scan.minutes?.['24'] ? '24' : null;
    const rows = Object.entries(scan.rows).map(([sym, r]) => ({ sym, r, c: win ? r.changes?.[win] : null }));
    let picked = [];
    let title = '';
    if (mode === 'squeeze') {
      if (!win) return reply('Для фильтра «Риск сквиза» пока нет пары снимков (1ч/4ч/24ч).');
      title = `Риск сквиза (окно ${win}ч, OI ≥ +3%, |Δ цены| ≤ 1%, |фандинг| ≥ 0,01%/ч):`;
      picked = rows
        .filter(({ r, c }) => c && c[1] >= 3 && Math.abs(c[0]) <= 1 && Math.abs(r.now[2]) >= 0.01)
        .sort((a, b) => b.c[1] - a.c[1])
        .slice(0, 5)
        .map(({ sym, r, c }) => ({ sym, text: `${sym}: OI ${fmtPct(c[1])}, цена ${fmtPct(c[0])}, фандинг ${r.now[2].toFixed(4)}%/ч (${r.now[2] < 0 ? 'риск шортам' : 'риск лонгам'})` }));
    } else if (mode === 'oiUp' || mode === 'oiDown') {
      if (!win) return reply('Для рейтинга Δ OI пока нет пары снимков.');
      title = mode === 'oiUp' ? `Топ роста OI (${win}ч):` : `Топ снижения OI (${win}ч):`;
      picked = rows
        .filter(({ c }) => c && (mode === 'oiUp' ? c[1] > 0 : c[1] < 0))
        .sort((a, b) => mode === 'oiUp' ? b.c[1] - a.c[1] : a.c[1] - b.c[1])
        .slice(0, 5)
        .map(({ sym, c }) => ({ sym, text: `${sym}: OI ${fmtPct(c[1])}, цена ${fmtPct(c[0])}` }));
    } else {
      title = mode === 'fundNeg' ? 'Самый отрицательный фандинг / ч:' : mode === 'fundPos' ? 'Самый положительный фандинг / ч:' : 'Топ фандинг по модулю / ч:';
      picked = rows
        .filter(({ r }) => mode === 'fundNeg' ? r.now[2] < 0 : mode === 'fundPos' ? r.now[2] > 0 : true)
        .sort((a, b) => mode === 'fundNeg' ? a.r.now[2] - b.r.now[2] : mode === 'fundPos' ? b.r.now[2] - a.r.now[2] : Math.abs(b.r.now[2]) - Math.abs(a.r.now[2]))
        .slice(0, 5)
        .map(({ sym, r }) => ({ sym, text: `${sym}: ${r.now[2] > 0 ? '+' : ''}${r.now[2].toFixed(4)}%/ч (OI ${fmtUsdShort(r.now[0] * r.now[1])})` }));
    }
    if (!picked.length) return reply(`${title}\nСовпадений в текущем снимке (${ageMin} мин назад) нет.`);
    reply(`${title}\n` + picked.map((p, i) => `${i + 1}. ${p.text}`).join('\n'),
      picked.map(p => [`Открыть ${p.sym}`, p.sym]), true);
  }

  let argusProCache = null;
  let argusProTs = 0;
  async function loadArgusPro() {
    if (argusProCache && Date.now() - argusProTs < 180_000) return argusProCache;
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 9000);
    try {
      const res = await fetch(`${ARGUS_PRO_URL}?t=${Date.now()}`, { cache: 'no-store', credentials: 'omit', signal: ctrl.signal });
      if (!res.ok) throw new Error('HTTP ' + res.status);
      const json = await res.json();
      if (!json || !Array.isArray(json.items)) throw new Error('schema');
      argusProCache = json;
      argusProTs = Date.now();
      return json;
    } finally {
      clearTimeout(timer);
    }
  }

  async function argusProQuery(filterCoin = null) {
    reply(filterCoin ? `Загружаю сигналы ARGUS PRO по ${filterCoin}…` : 'Загружаю свежие 4H-сигналы ARGUS PRO…', [], false, false);
    try {
      const snap = await loadArgusPro();
      const tf = api.getState().tf === '1h' || api.getState().tf === '15m' ? api.getState().tf : '4h';
      const useTf = filterCoin ? tf : '4h';
      const matched = [];
      for (const item of snap.items) {
        if (filterCoin && item.symbol !== filterCoin) continue;
        const td = item.tf?.[useTf];
        const evs = (td?.events || []).filter(e => e.barsAgo <= 3);
        if (!evs.length) continue;
        const score = td?.tradePlan?.score || 0;
        const uniqueSys = new Set(evs.map(e => e.system)).size;
        const freshest = Math.min(...evs.map(e => e.barsAgo));
        matched.push({ item, evs, score, uniqueSys, freshest });
      }
      matched.sort((a, b) => b.score - a.score || b.uniqueSys - a.uniqueSys || a.freshest - b.freshest || a.item.rank - b.item.rank);
      const dt = snap.updatedAt ? new Date(snap.updatedAt).toISOString().slice(11, 16) + ' UTC' : '—';
      if (!matched.length) {
        return reply(`ARGUS PRO (${useTf.toUpperCase()}, снимок ${dt}): свежих совпадений (≤3 бара)${filterCoin ? ' по ' + filterCoin : ''} нет.`);
      }
      const top = matched.slice(0, 5);
      const lines = [`ARGUS PRO · ${useTf.toUpperCase()} (снимок ${dt}, найдено ${matched.length}):`];
      top.forEach((m, i) => {
        const codes = m.evs.map(e => `${e.code} ${e.dir} (${e.barsAgo}б)`).slice(0, 3).join(', ');
        lines.push(`${i + 1}. ${m.item.symbol}${m.score ? ' [score ' + m.score + ']' : ''}: ${codes}`);
      });
      reply(lines.join('\n'), top.map(m => [`${m.item.symbol} ${useTf.toUpperCase()}`, `Открой ${m.item.symbol} ${useTf}`]), true);
    } catch {
      reply('Не удалось загрузить снимок ARGUS PRO (argus-signals.json). Попробуйте позже.');
    }
  }

  // ---- UTILITIES ----
  const THEME_MAP = {
    полночь: ['sapphire', 'Полночь'], сапфир: ['sapphire', 'Полночь'], темная: ['sapphire', 'Полночь'],
    ночь: ['night', 'Ночь'],
    сияние: ['aurora', 'Сияние'],
    изумруд: ['emerald', 'Изумруд'],
    золото: ['gold', 'THS Золото'],
    лен: ['linen', 'Лён'],
    бумага: ['paper', 'Бумага'], светлая: ['paper', 'Бумага'],
    серебро: ['silver', 'Серебро']
  };
  function applyThemeById(tid) {
    const pick = () => {
      const card = $(`.u2-theme-card[data-tid="${tid}"]`);
      if (card) { card.click(); return true; }
      return false;
    };
    const allPill = $('.u2-theme-filters .u2-tf-pill');
    if (allPill && !allPill.classList.contains('is-active')) allPill.click();
    if (!pick()) {
      const triggerTheme = $('.u2-theme-btn');
      triggerTheme?.click();
      $('.u2-theme-filters .u2-tf-pill')?.click();
      const ok = pick();
      triggerTheme?.click();
      return ok;
    }
    return true;
  }

  function runUtility(q) {
    const themeMatch = q.match(/^(?:включи |поставь )?(?:тему |тема )?(полночь|сапфир|ночь|сияние|изумруд|золото|лен|бумага|бумагу|серебро|светлая тема|темная тема)$/);
    if (themeMatch) {
      let key = themeMatch[1].replace(' тему', '').replace(' тема', '').replace('бумагу', 'бумага');
      const pair = THEME_MAP[key];
      if (pair && applyThemeById(pair[0])) {
        reply(`Включила тему «${pair[1]}».`);
        return true;
      }
    }
    if (/^(лог шкала|логарифмическая шкала|включи лог|линейная шкала|выключи лог)$/.test(q)) {
      const logBtn = $('.ths-log-btn') || $('button[title*="Логарифмическая"]');
      if (!logBtn) { reply('Кнопка Log-шкалы не найдена.'); return true; }
      const wantLog = !/линейная|выключи/.test(q);
      const isLog = logBtn.getAttribute('aria-pressed') === 'true';
      if (isLog !== wantLog) logBtn.click();
      reply(wantLog ? 'Включена логарифмическая шкала.' : 'Включена линейная шкала.');
      return true;
    }
    if (/^(к цене|сброс масштаба|сбрось масштаб|покажи весь график)$/.test(q)) {
      $('#reset')?.click();
      reply('Масштаб сброшен к текущей цене.');
      return true;
    }
    if (/^(полный экран|на весь экран|выйди из полного экрана|выйти из полного экрана)$/.test(q)) {
      const fs = $('#fullscreen');
      if (!fs) { reply('Кнопка полноэкранного режима не найдена.'); return true; }
      const isWide = terminal.classList.contains('wide');
      const wantWide = !/выйди|выйти/.test(q);
      if (isWide !== wantWide) fs.click();
      reply(wantWide ? 'Включён полноэкранный режим.' : 'Вышла из полноэкранного режима.');
      return true;
    }
    const presetMatch = q.match(/^пресет (smc|смс|поток|чистый|мой)$|^сохрани мой пресет$/);
    if (presetMatch) {
      const bar = $('.ths-presets-bar');
      if (!bar) { reply('Панель пресетов не найдена.'); return true; }
      const btns = all('button', bar);
      const want = presetMatch[0].includes('сохрани') ? 'Сохранить мой'
        : presetMatch[1] === 'smc' || presetMatch[1] === 'смс' ? 'SMC'
        : presetMatch[1] === 'поток' ? 'Поток'
        : presetMatch[1] === 'чистый' ? 'Чистый' : 'Мой';
      const target = btns.find(b => b.textContent.includes(want));
      if (target) { target.click(); reply(`Применила: ${target.textContent.trim()}.`); return true; }
    }
    const vecHor = q.match(/^вектор (1 ?ч|4 ?ч|1 ?д)$/);
    if (vecHor) {
      const code = vecHor[1].replace(' ', '').replace('ч', 'h').replace('д', 'd');
      const btn = $(`.ths-p7-hbtn[data-h="${code}"]`);
      if (btn) { btn.click(); reply(`Горизонт Вектора THS: ${code.toUpperCase()}.`); return true; }
      reply('Панель Вектора THS ещё загружается.');
      return true;
    }
    if (/^(в избранное|добавь в избранное|убери из избранного)$/.test(q)) {
      const star = $('.ths-star-btn');
      if (!star) { reply('Кнопка избранного не найдена.'); return true; }
      const isFav = star.getAttribute('aria-pressed') === 'true';
      const wantFav = !/убери/.test(q);
      if (isFav !== wantFav) star.click();
      reply(wantFav ? `${api.getState().coin} в избранном.` : `${api.getState().coin} убрана из избранного.`);
      return true;
    }
    if (/^(риск калькулятор|калькулятор риска|открой риск)$/.test(q)) {
      const rb = $('.u2-risk-btn') || all('.ths-bar-actions button').find(b => b.textContent.includes('Риск'));
      if (rb) { rb.click(); reply('Открыла калькулятор риска.'); return true; }
    }
    if (/^(сделай карточку|снимок png|карточка png)$/.test(q)) {
      const cb = all('.u2-more-pop button, .ths-bar-actions button').find(b => /Карточка|Снимок PNG/.test(b.textContent));
      if (cb) { cb.click(); reply('Открыла генератор PNG-карточки.'); return true; }
    }
    if (/^(скопируй ссылку|ссылка на график|поделиться)$/.test(q)) {
      const sb = all('.u2-more-pop button, .ths-bar-actions button').find(b => b.textContent.includes('Ссылка'));
      if (sb) { sb.click(); reply('Ссылка на сетап скопирована (или обновлена в адресной строке).'); return true; }
    }
    return false;
  }

  // ---- COMPACT JSON SNAPSHOT & LOCAL COMPREHENSIVE BRIEF ----
  function buildSnapshot() {
    const st = api.getState();
    const { coin, tf, bars, data, deriv, scan, periods } = st;
    const mag = getFreshMagnet(st);
    const flatModel = window.__THS_P8_FLAT__?.getModel?.();
    const p4 = window.__THS_P4_STATE__;
    const lad = p4?.computeLadder?.(bars, data);
    const sltp = p4?.computeSltp?.(bars, data);
    const activeSystems = all('#u2IndPane [data-ind].is-on').map(card => ({
      name: $('.u2-ind-title', card)?.textContent,
      hud: all('.u2-ind-kv, .u2-ind-note', card).map(r => r.textContent.trim()).join(' · ').slice(0, 140)
    }));
    const row = scan?.rows?.[coin];
    const argusItem = argusProCache?.items?.find(x => x.symbol === coin);
    const argusEvents = argusItem?.tf?.['4h']?.events?.filter(e => e.barsAgo <= 3)?.map(e => `${e.code} ${e.dir} (${e.barsAgo}б)`) || null;

    return {
      coin,
      tf,
      price: bars.at(-1)?.close ?? null,
      candle: data?.last ? {
        closeTimeUtc: new Date((data.last.time + (periods[tf] || 3600)) * 1000).toISOString().slice(11, 16),
        open: data.last.open, high: data.last.high, low: data.last.low, close: data.last.close,
        volume: data.last.volume, regime: data.regime, adx: Number(data.adx.toFixed(1)),
        atr: Number(data.atr.toPrecision(4)), range20: [data.low, data.high], back: data.back
      } : null,
      derivatives: deriv ? {
        fundingPctPerHour: Number((deriv.f * 100).toFixed(5)),
        oiUsd: Math.round(deriv.oiUsd || 0),
        deltaOi1hPct: row?.changes?.['1']?.[1] ?? null,
        deltaOi4hPct: row?.changes?.['4']?.[1] ?? null,
        deltaOi24hPct: row?.changes?.['24']?.[1] ?? null,
        bidAsk: all('.ths-ob-row > *').map(e => e.textContent.trim()).filter(Boolean).join(' · ') || $('.ths-ob-row')?.textContent?.trim()?.replace(/\s+/g, ' ') || null
      } : null,
      vector: $('.ths-p7-vstat > b')?.textContent ? {
        horizon: $('.ths-p7-hbtn.is-active .ths-p7-h-tf')?.textContent || '',
        stat: $('.ths-p7-vstat > b')?.textContent || '',
        invalidation: $('.ths-p7-vinv b')?.textContent || ''
      } : null,
      magnet: mag ? {
        totalLongsUsd: Math.round(mag.totalLongs || 0),
        totalShortsUsd: Math.round(mag.totalShorts || 0),
        topShorts: (mag.shorts || []).slice(0, 2).map(z => ({ px: Number(z.price.toPrecision(5)), usd: Math.round(z.usd), distPct: Number(z.distPct.toFixed(2)), status: z.status || '' })),
        topLongs: (mag.longs || []).slice(0, 2).map(z => ({ px: Number(z.price.toPrecision(5)), usd: Math.round(z.usd), distPct: Number(z.distPct.toFixed(2)), status: z.status || '' }))
      } : null,
      flat: flatModel ? {
        active: !!flatModel.activeFlat,
        stage: flatModel.activeFlat?.badge || null,
        hi: flatModel.focusTarget?.hi ?? null,
        lo: flatModel.focusTarget?.lo ?? null,
        widthPct: flatModel.focusTarget?.widthPct != null ? Number(flatModel.focusTarget.widthPct.toFixed(2)) : null,
        posPct: flatModel.analytics?.posPct != null ? Math.round(flatModel.analytics.posPct) : null,
        touchUp1d: flatModel.analytics?.touchUp1d ?? null,
        touchDn1d: flatModel.analytics?.touchDn1d ?? null,
        shortsAboveUsd: Math.round(flatModel.analytics?.shortsAboveUsd || 0),
        longsBelowUsd: Math.round(flatModel.analytics?.longsBelowUsd || 0)
      } : null,
      ladder: lad ? {
        dir: lad.activeDir > 0 ? 'BULL' : 'BEAR',
        basePx: Number(lad.basePx.toPrecision(5)),
        balance: lad.balance ? Number(lad.balance.price.toPrecision(5)) : null,
        invPx: Number(lad.invPx.toPrecision(5)),
        targets: (lad.levels || []).slice(0, 5).map(l => ({ tag: l.tag, px: Number(l.price.toPrecision(5)), reachPct: l.reachPct }))
      } : null,
      sltp: sltp ? {
        longTp: Number(sltp.tpLong.toPrecision(5)), longSl: Number(sltp.slLong.toPrecision(5)),
        shortTp: Number(sltp.tpShort.toPrecision(5)), shortSl: Number(sltp.slShort.toPrecision(5))
      } : null,
      activeSystems,
      argusPro4hEvents: argusEvents
    };
  }

  function localComprehensiveBrief(snap, prefixNote = '') {
    const lines = [];
    if (prefixNote) lines.push(prefixNote);
    if (!snap.candle) {
      return reply((prefixNote ? prefixNote + '\n' : '') + `Для разбора нужны свежие закрытые свечи ${snap.coin} · ${snap.tf}.`, [['Обновить обзор', 'Обзор']]);
    }
    lines.push(`${snap.coin} · ${snap.tf.toUpperCase()} · закрытие ${snap.candle.closeTimeUtc} UTC · ${fmtPx(snap.candle.close)}.`);
    lines.push(`Факт: режим ${snap.candle.regime} (ADX ${snap.candle.adx}), диапазон 20 св. ${fmtPx(snap.candle.range20[0])} — ${fmtPx(snap.candle.range20[1])}, возврат: ${snap.candle.back}.`);
    if (snap.vector?.stat) {
      lines.push(`Вектор THS ${snap.vector.horizon}: ${snap.vector.stat}${snap.vector.invalidation ? ' (отмена ' + snap.vector.invalidation + ')' : ''}.`);
    }
    if (snap.flat?.active) {
      lines.push(`Флэт [${snap.flat.stage}]: ${fmtPx(snap.flat.lo)} — ${fmtPx(snap.flat.hi)} (${snap.flat.widthPct}%), цена ${snap.flat.posPct}%.`);
    }
    if (snap.magnet) {
      const s0 = snap.magnet.topShorts[0];
      const l0 = snap.magnet.topLongs[0];
      const magExtra = [s0 ? `▲ ${fmtPx(s0.px)} (${fmtUsdShort(s0.usd)})` : '', l0 ? `▼ ${fmtPx(l0.px)} (${fmtUsdShort(l0.usd)})` : ''].filter(Boolean).join(', ');
      lines.push(`MAGNET ±10%: лонги ${fmtUsdShort(snap.magnet.totalLongsUsd)}, шорты ${fmtUsdShort(snap.magnet.totalShortsUsd)}${magExtra ? ' · пики ' + magExtra : ''}.`);
    }
    if (snap.derivatives) {
      const oi = snap.derivatives.oiUsd ? ` · OI ${fmtUsdShort(snap.derivatives.oiUsd)}` : '';
      const d1 = snap.derivatives.deltaOi1hPct != null ? ` (1ч ${fmtPct(snap.derivatives.deltaOi1hPct)})` : '';
      lines.push(`Фандинг: ${snap.derivatives.fundingPctPerHour}%/ч${oi}${d1}.`);
    }
    if (snap.ladder?.balance) {
      lines.push(`Лесенка (${snap.ladder.dir}): баланс ${fmtPx(snap.ladder.balance)}, отбой ${fmtPx(snap.ladder.invPx)}.`);
    }
    if (snap.argusPro4hEvents?.length) {
      lines.push(`ARGUS PRO 4H: ${snap.argusPro4hEvents.join(', ')}.`);
    }
    lines.push('Расчётные ориентиры, не финсовет. Риск — 1–2%.');
    reply(lines.join('\n'), [
      ['⌖ Уровни', 'Уровни'], ['△ Вектор', 'Вектор'], ['▭ Флэт', 'Что по флэту?'], ['◇ MAGNET', 'Баланс MAGNET']
    ], true);
  }

  function analyze(q) {
    const { coin, tf, bars, data, periods } = api.getState();
    const retry = [['Обновить обзор', 'Обзор']];
    if (!data?.last || !bars.length || Date.now() / 1000 - data.last.time >= 2 * periods[tf] + 90) {
      return reply('Для разбора нужны свежие закрытые свечи ' + coin + ' · ' + tf + '. Проверьте поток данных.', retry);
    }
    if (/полный разбор|сводный разбор/.test(q)) return localComprehensiveBrief(buildSnapshot());
    const fmt = api.fmt;
    const closeTime = new Date((data.last.time + periods[tf]) * 1000).toISOString().slice(11, 16);
    const title = coin + ' · ' + tf + ' · закрытие в ' + closeTime + ' UTC · ' + fmt(data.last.close);
    const range = 'Диапазон ' + fmt(data.low) + ' — ' + fmt(data.high);
    const direction = data.regime + ' · ADX ' + data.adx.toFixed(1);
    const vector = $('.ths-p7-vstat > b')?.textContent;
    const cancel = $('.ths-p7-vinv b')?.textContent;
    const horizon = $('.ths-p7-hbtn.is-active .ths-p7-h-tf')?.textContent;
    const forecast = vector ? 'Вектор THS ' + (horizon || '') + ' · ' + vector + (cancel ? ' · отмена ' + cancel : '') : '';
    if (/вектор|отмен|цел/.test(q)) {
      return reply(forecast || 'Вектор ещё не рассчитан. Дождитесь загрузки данных.',
        [['Показать вектор', 'Вектор'], ['Лесенка хода', 'Ход']]);
    }
    if (/уров|диапазон/.test(q)) return reply(title + '. ' + range + '. Возврат после выхода — ' + data.back + '.', [['Показать уровни', 'Уровни']]);
    const cards = [[range + '  ›', 'Уровни'], ['Возврат после выхода · ' + data.back + '  ›', 'Возврат']];
    if (forecast) cards.push([forecast + '  ›', 'Вектор']);
    const last = data.last;
    cards.push(['Свеча · минимум ' + fmt(last.low) + ' · максимум ' + fmt(last.high) + '  ›', 'Импульс']);
    if (Number.isFinite(last.volume)) cards.push(['Объём свечи · ' + fmt(last.volume) + '  ›', 'Объём']);
    cards.push(['✦ Полный разбор  ›', 'Полный разбор']);
    reply(title + '. ' + direction + '. Выберите карточку, чтобы показать слой.', cards);
  }

  // ---- OPTIONAL ZERO-BILL HYBRID LLM CLIENT WITH AUTO-FALLBACK ----
  const LLM_SYSTEM_PROMPT = [
    'Ты Астра — лаконичный аналитик терминала RADAR LITE экосистемы The Harmony Systems (THS).',
    'Отвечай по-русски, 3–6 коротких предложений без воды и без markdown-звёздочек **.',
    'Используй ТОЛЬКО цифры из переданного JSON-снимка. Никогда не выдумывай цены, проценты, объёмы или сигналы.',
    'Чётко разделяй: факт закрытой свечи, расчётный ориентир системы THS и сценарии BULL / BEAR с точкой отмены.',
    'Запрещены обещания прибыли, «100%», «гарантированно», конспирология про охоту за стопами.',
    'Если пользователь просит переключить график/слой/тему — можешь вернуть строгий JSON {"reply":"...","commands":["..."]} (макс. 3 простые команды). Иначе отвечай обычным текстом.'
  ].join(' ');

  async function callLlmEndpoint(cfg, messages, maxTokens = 450, timeoutMs = 12000) {
    if (!isAllowedLlmUrl(cfg.url)) throw Object.assign(new Error('bad_url'), { code: 'bad_url' });
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), timeoutMs);
    const headers = { 'Content-Type': 'application/json' };
    if (cfg.key) headers.Authorization = 'Bearer ' + cfg.key;
    try {
      const res = await fetch(cfg.url.trim(), {
        method: 'POST',
        headers,
        body: JSON.stringify({
          model: (cfg.model || 'auto').trim(),
          messages,
          temperature: 0.2,
          max_tokens: maxTokens
        }),
        signal: ctrl.signal,
        credentials: 'omit'
      });
      if (!res.ok) {
        const err = new Error('HTTP ' + res.status);
        err.status = res.status;
        throw err;
      }
      const data = await res.json();
      const content = data?.choices?.[0]?.message?.content;
      if (typeof content !== 'string' || !content.trim()) throw new Error('empty');
      return content.trim();
    } finally {
      clearTimeout(timer);
    }
  }

  async function askLLM(question, snap) {
    const userPayload = `Вопрос трейдера: ${question}\nСнимок терминала JSON:\n${JSON.stringify(snap)}`;
    try {
      status.textContent = 'Запрашиваю LLM по реальным данным THS…';
      const raw = await callLlmEndpoint(llmCfg, [
        { role: 'system', content: LLM_SYSTEM_PROMPT },
        { role: 'user', content: userPayload }
      ], 450, 12000);
      status.textContent = hint;
      let textOut = raw;
      let cmds = [];
      if (raw.startsWith('{') && raw.endsWith('}')) {
        try {
          const parsed = JSON.parse(raw);
          if (typeof parsed.reply === 'string' && parsed.reply.trim()) {
            textOut = parsed.reply.trim();
            if (Array.isArray(parsed.commands)) cmds = parsed.commands.filter(x => typeof x === 'string').slice(0, 3);
          }
        } catch {}
      }
      textOut = textOut.replace(/\*\*/g, '');
      reply(textOut, [['✦ Полный разбор', 'Полный разбор']], false, true, true);
      for (const cmd of cmds) {
        runLocal(cmd, true);
      }
    } catch (err) {
      let note = 'LLM-шлюз недоступен — ответила локально по данным THS.';
      if (err?.status === 429) note = 'Лимит бесплатной квоты LLM — ответила локально по данным THS.';
      else if (err?.status === 401 || err?.status === 403) note = 'Проверьте API-ключ в ⚙ — ответила локально по данным THS.';
      else if (err?.code === 'bad_url') note = 'Недопустимый URL в ⚙ (нужен https или localhost) — ответила локально.';
      status.textContent = note;
      localComprehensiveBrief(snap, note);
    }
  }

  // ---- COMMAND ROUTER ----
  function isLikelyPartialMutation(q) {
    return /^(включи|выключи|отключи|убери|скрой|оставь|добавь|поставь)\s+/.test(q) && /\s+и\s+/.test(q);
  }

  function profileSummary(q, id) {
    const profile = window.__THS_P6_MAGNET__?.profile;
    const state = api.getState();
    const model = getFreshMagnet(state);
    if (!profile || !model) return reply('Нет свежей оценки MAGNET.');
    const five = /пять|5/.test(q);
    if (five) profile.show(5);
    let zones = profile.peaks(model, 7);
    zones.sort((a, b) => b.usd - a.usd);
    let title = 'Крупнейший пик';
    if (id) {
      zones = zones.filter(z => z.side + z.peakIndex === id);
      title = 'Выбранная зона';
    } else if (/ближайш/.test(q)) {
      zones.sort((a,b) => Math.abs(a.distPct) - Math.abs(b.distPct));
      title = 'Ближайшая зона';
    } else if (/вырос|растут/.test(q)) {
      zones = zones.filter(z => z.deltaUsd > 0).sort((a,b) => b.deltaUsd-a.deltaUsd);
      title = 'Рост за 24 ч';
    } else if (/цель|ц1/.test(q)) {
      const lad = window.__THS_P4_STATE__?.computeLadder?.(state.bars, state.data);
      const target = lad?.levels?.[0]?.price;
      if (!Number.isFinite(target)) return reply('У «Лесенки» пока нет первой цели.');
      zones = zones.filter(z => z.pxLo <= target && target <= z.pxHi);
      title = 'Совпадение с Ц1 · ' + fmtPx(target);
    } else if (five) title = 'Крупные скопления';
    const lines = zones.slice(0, five || /Рост/.test(title) ? 5 : 1).map(z => profile.describe(z,model));
    reply([model.coin + ' · ' + model.tf + ' · ' + title, ...(lines.length ? lines : ['В выбранном диапазоне совпадений нет.']),
      'Модель MAGNET оценивает потенциальные ликвидации.'].join('\n'), [
      ['Показать профиль','Включи профиль ликвидаций'],
      ['Ближайший магнит','Где ближайший магнит?'],
      ['Рост за сутки','Какие зоны выросли за последние сутки?']
    ]);
  }

  window.addEventListener('ths:profile-ask', e => {
    if (terminal.classList.contains('wide')) $('#fullscreen').click();
    open(true);
    profileSummary('', e.detail.id);
  });

  function runLocal(raw, fromLlm = false) {
    const text = String(raw || '').trim();
    const q = norm(text).replace(/^(астра|astra) /, '');
    if (!q) return true;
    const list = controls();
    const systems = list.filter(x => x.system);
    const buttons = xs => xs.map(x => [(x.on() ? '✓ ' : '') + x.name, (x.on() ? 'Выключи ' : 'Включи ') + x.name]);

    if (/^(где (самое крупное скопление( ликвидаций)?|ближайший магнит|крупнейший магнит)|какие зоны (выросли( за (последние )?сутки)?|растут)|покажи (пять|5) (крупнейших )?(скоплений|пиков|зон)|какая зона совпадает с (первой целью( ths)?|ц1)|пики магнет)$/.test(q)) {
      profileSummary(q); return true;
    }
    if (/^сколько (шортов над ценой|лонгов под ценой)$/.test(q)) {
      const model = getFreshMagnet(api.getState());
      if (!model) { reply('Нет свежей оценки MAGNET.'); return true; }
      const shorts = q.includes('шортов');
      const { minPx, step, shortBins, longBins } = model.nowSnap;
      const amount = (shorts ? shortBins : longBins).reduce((sum, v, i) => {
        const offset = (minPx + (i + 0.5) * step) / model.refPrice - 1;
        return sum + (Math.abs(offset) <= 0.1 && (shorts ? offset > 0 : offset < 0) ? v : 0);
      }, 0);
      reply(model.coin + ' · MAGNET · ' + (shorts ? 'Шорты выше цены' : 'Лонги ниже цены') +
        ' в пределах 10%: ≈' + fmtAmountRu(amount) + (model.estimatedOi ? '. OI оценён по обороту.' : '. OI Hyperliquid.'),
        [['Показать профиль', 'Включи профиль ликвидаций']]);
      return true;
    }
    if (/^(баланс (магнет|magnet)|сколько лонгов и шортов|сводка)$/.test(q)) { magnet(); return true; }
    if (q === 'останови сводки') { stopReminder(); reply('Сводки отключены.'); return true; }
    const interval = q.match(/^(?:сводка|напоминай) каждые (5|15|30) мин(?:ут)?$/);
    if (interval) {
      stopReminder();
      reminder = setInterval(() => { if (!document.hidden && !listening && !pane.hidden) magnet(); }, Number(interval[1]) * 60000);
      updateContext();
      reply('Сводка MAGNET каждые ' + interval[1] + ' мин для открытой монеты, пока вкладка видима и панель открыта. Для озвучивания включите звук.', [['Остановить сводки', 'Останови сводки']]);
      return true;
    }

    // Flat (pack8)
    if (/^(флэт|флет|что по флэту|что по флету|боковик|границы флэта|границы флета|анализ флэта|анализ флета)$/.test(q)) { flatSummary(); return true; }
    if (/^(прошлый|предыдущий) (флэт|флет)$/.test(q)) { flatStep(-1); return true; }
    if (/^следующий (флэт|флет)$/.test(q)) { flatStep(1); return true; }
    if (/^сбрось фокус (флэта|флета)$/.test(q)) {
      window.__THS_P8_FLAT__?.resetFocusView?.();
      reply('Фокус на флэте сброшен.');
      return true;
    }
    if (/^(поставь алерт на выход|алерт на выход|алерт флэта|алерт флета|сними алерт флэта|сними алерт флета)$/.test(q)) { flatAlert(); return true; }

    // Derivatives & orderbook
    if (/^(фандинг|что с фандингом|какой фандинг|деривативы|oi|ои|что с oi|что с ои|открытый интерес|какой oi|стакан|бид аск)$/.test(q)) { derivativesSummary(); return true; }
    if (/^(сравнить 3 биржи|сравни биржи|фандинг на 3 биржах)$/.test(q)) { compareVenues(); return true; }

    // Ladder & SL/TP (pack4)
    if (/^(лесенка хода|что по лесенке|где баланс|где отбой|цели хода)$/.test(q)) { ladderSummary(); return true; }
    if (/^(расчетные sl tp|где стоп и тейк|ориентиры стопа|стоп и тейк сводка)$/.test(q)) { sltpSummary(); return true; }

    // ARGUS Lite & PRO
    if (/^(риск сквиза|где риск сквиза|где сквиз|сквизы)$/.test(q)) { argusLiteQuery('squeeze'); return true; }
    if (/^(топ oi|рост oi|топ роста oi)$/.test(q)) { argusLiteQuery('oiUp'); return true; }
    if (/^(снижение oi|падение oi|сброс oi)$/.test(q)) { argusLiteQuery('oiDown'); return true; }
    if (/^(отрицательный фандинг|топ отрицательного фандинга)$/.test(q)) { argusLiteQuery('fundNeg'); return true; }
    if (/^(положительный фандинг|топ положительного фандинга)$/.test(q)) { argusLiteQuery('fundPos'); return true; }
    if (/^(топ фандинг|где большой фандинг)$/.test(q)) { argusLiteQuery('fundAbs'); return true; }
    if (/^((аргус|argus)( про| pro)?|сигналы (аргус|argus)( про| pro)?|что нашел (аргус|argus)|свежие сигналы|сигналы 4h)$/.test(q)) {
      argusProQuery(null);
      return true;
    }
    if (/^сигналы по /.test(q)) {
      const rest = q.replace(/^сигналы по /, '').trim();
      const tickers = new Map(all('#coin option').map(o => [norm(o.value), o.value]));
      const tk = resolveTicker(rest, tickers) || api.getState().coin;
      argusProQuery(tk);
      return true;
    }

    // Utilities
    if (runUtility(q)) return true;

    if (/^(помощь|команды|справка|что ты умеешь)$/.test(q)) {
      reply('Примеры: «BTC 4h», «Открой эфир на 4 часах и сделай обзор», «Что по флэту?», «Что с фандингом?», «Где риск сквиза?», «Сигналы ARGUS», «Тема Бумага», «Оставь только Тринити и уровни». Команды выполняются локально; свободные вопросы можно отправлять в бесплатную LLM (⚙).', [
        ['Открой биткоин на 4 часах', 'Открой биткоин на 4 часах'], ['Все слои', 'Слои'], ['Чистый график', 'Чистый график']
      ]);
      return true;
    }
    if (/^(что включено|что активно|какие системы сейчас активны|активные слои)$/.test(q)) {
      const active = list.filter(x => x.on() && (!q.includes('системы') || x.system));
      reply(active.length ? 'Сейчас включены. Нажмите, чтобы скрыть.' : 'Слои и индикаторы не выбраны.', buttons(active), true);
      return true;
    }
    if (/^(слои|все слои|покажи список слоев)$/.test(q)) {
      reply('Слои графика · ✓ включено на момент запроса', buttons(list.filter(x => !x.system)), true);
      return true;
    }
    if (/^(системы|системы тхс|системы ths|индикаторы)$/.test(q)) {
      reply('Наборы THS и индикаторы. Выберите нужный инструмент.', [
        ['Ложный пробой', 'Ложный пробой'], ['Структура SMC', 'Структура SMC'],
        ['Лесенка хода', 'Ход'], ['Расчётные SL/TP', 'SL / TP'], ...buttons(systems)
      ], true);
      return true;
    }
    if (/^(полный разбор|сводный разбор|обзор|разбор графика|что интересного( сейчас)?|что сейчас|что происходит|какая сейчас фаза рынка|анализ( монеты)?|где (ближайшие )?(уровни|цели|отмена сценария)|куда направлен вектор|что показывает вектор)$/.test(q)) {
      analyze(q);
      return true;
    }
    if (/^(верни как было|назад|отмена|отмени|верни предыдущие настройки графика)$/.test(q)) {
      const prev = undo.pop();
      if (!prev) { reply('Пока нет команд для отмены.'); return true; }
      navigate(prev.coin, prev.tf);
      list.forEach(x => x.set(prev.enabled.includes(x.id)));
      updateContext();
      reply('Вернула предыдущие настройки графика.');
      return true;
    }

    const impulse = /^(покажи |открой |включи )?импульсы и систем+ы$/.test(q);
    const clean = /^(чистый график|очисти(ть)? график|убери все|выключи все)$/.test(q);
    const explain = /^(что показывает|объясни|расскажи про) /.test(q);
    const parsed = clean ? { chosen: list } : parse(impulse ? 'импульсы' : q.replace(/^(что показывает|объясни|расскажи про) /, ''), list);
    const hide = clean || /(^| )(убери|выключи|отключи|скрой)( |$)/.test(q);
    const only = /(^| )только( |$)/.test(q);

    if (!parsed || (only && !parsed.chosen.length) ||
      (hide && (!parsed.chosen.length || /(^| )(покажи|включи|оставь|добавь)( |$)/.test(q)))) {
      if (fromLlm) return false;
      return false;
    }

    const { chosen, coin, tf } = parsed;
    if (explain) {
      const x = chosen[0];
      if (!x) { reply('Укажите название слоя или системы.'); return true; }
      const hud = x.system && x.on() && api.getState().bars.length && x.hud();
      reply(x.name + ' · ' + (hud || x.description), [['Показать на графике', x.name]]);
      return true;
    }
    const before = api.getState();
    const changes = list.filter(x => chosen.includes(x) ? x.on() === hide : only && x.on());
    if (changes.length || coin && coin !== before.coin || tf && tf !== before.tf) remember(list);
    navigate(coin, tf);
    changes.forEach(x => x.set(chosen.includes(x) && !hide));
    updateContext();
    if (impulse) {
      reply('Включила импульсы старшего таймфрейма. Какую систему показать?', systems.map(x => [x.name, x.name]), true);
      return true;
    }
    const state = api.getState();
    const name = chosen.map(x => x.name).join(', ');
    const result = clean ? 'График очищен от слоёв и индикаторов.'
      : chosen.length ? (hide ? 'Скрыто · ' : only ? 'Оставила только · ' : 'Включено · ') + name : '';
    reply(state.coin + ' · ' + state.tf + '  ' + result, chosen.length === 1 && !hide
      ? [['Что показывает ' + chosen[0].name + '?', 'Объясни ' + chosen[0].name]] : []);
    return true;
  }

  async function run(raw) {
    const text = String(raw || '').trim();
    const q = norm(text).replace(/^(астра|astra) /, '');
    if (!q) return;
    message(text, true);

    // 1. Direct local command / integration (0 ms, 0 tokens)
    if (runLocal(raw, false)) return;

    // 2. Compound command: "<coin/tf> + <analysis>" (e.g., "открой эфир 4ч и сделай обзор")
    const compound = splitNavAndQuery(q);
    if (compound) {
      const targetCoin = compound.coin || api.getState().coin;
      const targetTf = compound.tf || api.getState().tf;
      navigate(compound.coin, compound.tf);
      await waitForPaint(targetCoin, targetTf, 5000);
      if (runLocal(compound.tail, false)) return;
      if (llmCfg.enabled && isAllowedLlmUrl(llmCfg.url) && !isLikelyPartialMutation(compound.tail)) {
        await askLLM(text, buildSnapshot());
        return;
      }
      reply('Переключила график, но вторую часть команды не распознала целиком.', [['✦ Полный разбор', 'Полный разбор'], ['Помощь', 'Помощь']]);
      return;
    }

    // 3. Preserve atomic guard for partial mutations like "включи уровни и неизвестную команду"
    if (isLikelyPartialMutation(q)) {
      reply('Не распознала команду целиком. График не меняла.', [['Примеры команд', 'Помощь'], ['Доступные слои', 'Слои']]);
      return;
    }

    // 4. Optional zero-bill hybrid LLM for free-form analytical questions (auto-fallback to local THS brief)
    if (llmCfg.enabled && isAllowedLlmUrl(llmCfg.url)) {
      await askLLM(text, buildSnapshot());
      return;
    }

    reply('Не распознала команду целиком. График не меняла.', [
      ['Примеры команд', 'Помощь'], ['Доступные слои', 'Слои'], ['✦ Полный разбор', 'Полный разбор']
    ]);
  }

  // ---- MIC ----
  function stopMic() {
    const session = listening;
    listening = null;
    session?.abort();
    mic.setAttribute('aria-pressed', 'false');
    status.textContent = hint;
  }
  function listen() {
    if (listening) return stopMic();
    silence();
    const session = new recognition();
    session.lang = 'ru-RU';
    session.interimResults = false;
    session.continuous = false;
    session.onresult = event => {
      if (listening !== session || pane.hidden) return;
      const result = event.results[0][0].transcript;
      stopMic();
      run(result);
    };
    session.onerror = event => {
      if (listening !== session) return;
      stopMic();
      status.textContent = event.error === 'not-allowed' ? 'Разрешите микрофон в настройках браузера.' : 'Речь не распознана. Повторите или напишите команду.';
    };
    session.onend = () => { if (listening === session) stopMic(); };
    try {
      listening = session;
      session.start();
      status.textContent = 'Слушаю… Нажмите ещё раз для отмены.';
      mic.setAttribute('aria-pressed', 'true');
    } catch { stopMic(); status.textContent = 'Не удалось включить микрофон.'; }
  }

  // ---- OPEN / CLOSE & ARGUS TAB PERSISTENCE ----
  function dockToActiveTab() {
    const argus = $('#argus');
    const targetParent = (!terminal.hidden || !argus) ? gridHost : argus;
    if (pane.parentElement !== targetParent) targetParent.prepend(pane);
  }
  function open(show) {
    pane.hidden = !show;
    dockToActiveTab();
    terminal.classList.toggle('ai-open', show);
    trigger.setAttribute('aria-expanded', show);
    if (show) {
      updateContext();
      if (!log.childElementCount) ideas();
      if (matchMedia('(pointer:fine)').matches) input.focus({ preventScroll: true });
    } else {
      stopMic();
      stopReminder();
      silence();
      settingsEl.hidden = true;
      settingsBtn.setAttribute('aria-expanded', 'false');
      trigger.focus({ preventScroll: true });
    }
    window.dispatchEvent(new Event('resize'));
  }

  trigger.onclick = () => open(pane.hidden);
  $('#scanTab')?.addEventListener('click', () => {
    setTimeout(() => { if (!pane.hidden) dockToActiveTab(); }, 0);
  });
  $('#chartTab')?.addEventListener('click', () => {
    setTimeout(() => { if (!pane.hidden) dockToActiveTab(); }, 0);
  });

  // ---- SETTINGS EVENTS ----
  setPreset.addEventListener('change', () => {
    const p = LLM_PRESETS[setPreset.value];
    if (!p) return;
    setUrl.value = p.url;
    setModel.value = p.model;
    setKey.value = p.key;
    setMsg.textContent = '';
  });
  settingsEl.addEventListener('click', async event => {
    const btn = event.target.closest('button[data-set]');
    if (!btn) return;
    const act = btn.dataset.set;
    if (act === 'reset') {
      llmCfg = { enabled: false, preset: 'omniroute', ...LLM_PRESETS.omniroute };
      saveLlmCfg();
      syncSettingsUI();
      setMsg.className = 'ai-set-msg';
      setMsg.textContent = 'Настройки сброшены (локальный режим).';
      return;
    }
    const draft = {
      enabled: setEnabled.checked,
      preset: LLM_PRESETS[setPreset.value] ? setPreset.value : 'custom',
      url: setUrl.value.trim(),
      model: setModel.value.trim() || 'auto',
      key: setKey.value.trim()
    };
    if (draft.url && !isAllowedLlmUrl(draft.url)) {
      setMsg.className = 'ai-set-msg is-warn';
      setMsg.textContent = 'Допустимы только https:// или http://localhost (127.0.0.1).';
      return;
    }
    if (act === 'save') {
      llmCfg = draft;
      saveLlmCfg();
      syncSettingsUI();
      setMsg.className = 'ai-set-msg';
      setMsg.textContent = llmCfg.enabled ? 'Сохранено. Гибридный режим включён.' : 'Сохранено. Локальный режим.';
      return;
    }
    if (act === 'test') {
      setMsg.className = 'ai-set-msg';
      setMsg.textContent = 'Проверка связи…';
      try {
        const ans = await callLlmEndpoint(draft, [{ role: 'user', content: 'Ответь одним словом: ОК' }], 16, 8000);
        setMsg.textContent = 'Связь есть: ' + ans.slice(0, 40);
      } catch (err) {
        setMsg.className = 'ai-set-msg is-warn';
        if (err?.status === 429) setMsg.textContent = 'Лимит квоты (429) — Астра перейдёт на локальный разбор.';
        else if (err?.status === 401 || err?.status === 403) setMsg.textContent = 'Ошибка ключа (' + err.status + '). Проверьте API-ключ.';
        else setMsg.textContent = 'Недоступен — Астра автоматически ответит локально.';
      }
    }
  });

  window.addEventListener('ths:pair-changing', updateContext);
  window.addEventListener('ths:painted', updateContext);
  $('form', pane).onsubmit = event => {
    event.preventDefault();
    stopMic();
    run(input.value);
    input.value = '';
  };
  pane.addEventListener('click', event => {
    const button = event.target.closest('button');
    if (!button || settingsEl.contains(button)) return;
    if (button.dataset.command) { stopMic(); run(button.dataset.command); }
    switch (button.dataset.do) {
      case 'close': open(false); break;
      case 'settings': {
        const show = settingsEl.hidden;
        settingsEl.hidden = !show;
        settingsBtn.setAttribute('aria-expanded', String(show));
        if (show) { populateVoiceUI(); syncSettingsUI(); }
        break;
      }
      case 'mic': listen(); break;
      case 'clear': stopMic(); silence(); log.replaceChildren(); ideas(); break;
      case 'undo': stopMic(); run('Назад'); break;
      case 'ideas': ideas(); break;
      case 'voice':
        silence();
        speaking = !speaking;
        voice.setAttribute('aria-pressed', speaking);
        try { localStorage.setItem('ths.ai.voice', speaking ? '1' : '0'); } catch {}
        if (speaking) speak('Озвучивание включено.');
        break;
    }
  });
  document.addEventListener('keydown', event => {
    if (!pane.hidden && event.key === 'Escape') {
      if (!settingsEl.hidden) {
        event.stopPropagation();
        settingsEl.hidden = true;
        settingsBtn.setAttribute('aria-expanded', 'false');
        return;
      }
      event.stopPropagation();
      open(false);
    }
  }, true);
})();
