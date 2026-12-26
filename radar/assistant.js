// THS AI • Local command interpreter. The terminal owns prices, indicators and chart state.
(() => {
  'use strict';
  const $ = (selector, root = document) => root.querySelector(selector);
  const all = (selector, root = document) => [...root.querySelectorAll(selector)];
  const api = window.__THS_RADAR__;
  const terminal = $('#terminal');
  if (!api || !terminal || !$('#tabs')) return;

  const trigger = document.createElement('button');
  trigger.id = 'askTHS';
  trigger.type = 'button';
  trigger.textContent = '✦ СПРОСИТЬ · THS AI';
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
      <button type="button" data-do="voice" aria-label="Озвучивать ответы" title="Озвучивать ответы" aria-pressed="false">Звук</button>
      <button type="button" data-do="close" aria-label="Закрыть помощника">×</button>
    </div>
    <div class="ai-log" role="log" aria-live="polite" aria-label="Диалог"></div>
    <div class="ai-tools">
      <button data-do="undo">↶ Назад</button><button data-do="clear">Очистить</button>
      <button data-do="ideas">✧ Идеи</button>
    </div>
    <form>
      <input aria-label="Команда Астре" placeholder="Спроси Астру…" autocomplete="off" maxlength="240">
      <button type="button" data-do="mic" title="Голосовая команда" aria-label="Голосовая команда" aria-pressed="false">
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true">
          <rect x="9" y="2" width="6" height="13" rx="3"/><path d="M5 10v2a7 7 0 0 0 14 0v-2M12 19v3M8 22h8"/>
        </svg>
      </button>
      <button type="submit" aria-label="Отправить">↑</button>
    </form>
    <small class="ai-status" role="status"></small>`;
  $('#terminal > .grid').prepend(pane);
  const log = $('.ai-log', pane);
  const input = $('input', pane);
  const status = $('.ai-status', pane);
  const mic = $('[data-do="mic"]', pane);
  const voice = $('[data-do="voice"]', pane);
  const recognition = window.SpeechRecognition || window.webkitSpeechRecognition;
  const synth = window.speechSynthesis;
  const hint = recognition ? 'Голос может обрабатываться сервисом браузера.' : 'Голосовой ввод недоступен. Введите команду.';
  status.textContent = hint;
  mic.disabled = !recognition;
  voice.disabled = !synth;
  let listening, speaking = false;
  try { speaking = !!synth && localStorage.getItem('ths.ai.voice') === '1'; } catch {}
  voice.setAttribute('aria-pressed', speaking);
  function silence() {
    if (speaking) synth?.cancel();
  }
  function speak(text) {
    if (!speaking || !text) return;
    silence();
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.lang = 'ru-RU';
    utterance.onerror = e => {
      if (!['interrupted','canceled'].includes(e.error)) status.textContent = 'Браузер не смог озвучить ответ.';
    };
    synth.speak(utterance);
  }
  function message(text, user = false) {
    const item = document.createElement('div');
    item.className = user ? 'ai-user' : 'ai-reply';
    item.textContent = text;
    log.append(item);
    while (log.children.length > 60) log.firstElementChild.remove();
    log.scrollTop = log.scrollHeight;
    return item;
  }
  function reply(text, choices = [], compact = false, aloud = true) {
    const item = message(text);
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
    reply('Я Астра. Управляю графиком по командам и объясняю расчёты THS. Попробуйте «Открой эфир на 4 часах».', [
      ['✦ Что интересного сейчас?', 'Обзор'], ['↗ Импульсы и системы','Импульсы и системы'],
      ['≋ Все слои','Слои'], ['◫ Системы THS','Системы'], ['⌖ Уровни','Где уровни?'],
      ['◇ Баланс MAGNET','Баланс MAGNET'], ['△ Вектор THS','Куда направлен вектор?'],
      ['▥ Объём и ход','Объём и ход'], ['◉ Что включено?','Что включено?'],
      ['＋ Команды','Помощь']
    ], true, false);
  }

  // Read the live controls on each request: some packs mount after the chart.
  const synonyms = {
    sr:'уровень|уровней', day:'вчерашние уровни', thsP4DailyOpen:'открытие|открытия дня',
    thsProUnfilled:'ди опен', thsProPivots:'пивот', bos:'бос|чоч', liq:'бсл|ссл|bsl|ssl',
    sweep:'снос|снятие ликвидности', events:'возвраты|пробои', thsP5Flat:'флеты|боковик',
    thsP5SRZones:'поддержка и сопротивление', thsP5HtfImpulse:'импульсы|импульсы старшего тф',
    thsP6LiqHeatmap:'тепловая карта|карта ликвидаций', thsP6LiqZones:'зоны ликвидаций|зоны магнет',
    thsP6LiqProfile:'профиль ликвидаций', thsP4Ladder:'лесенка|лесенка хода|цели|баланс',
    thsP7Vector:'вектор тхс|вектор ths', thsP4Sltp:'стоп и тейк|стопы|сл тп|риск',
    thsProCone:'конус|конус сигма', mtf:'мтф', thsP4BottomDeck:'нижняя панель',
    vol:'объемы', flow:'cvd|дельта|свд', vwap:'вивап|ввап|ви вап',
    bb:'боллинджер|полосы боллинджера|бб',
    turtle:'черепаха|черепаху|turtle|тертл', apexCore:'апекс|апекс кор|apex',
    apexExec:'апекс исполнение|апекс экзекьюшн|apex execution',
    smartFlow:'смарт флоу|смартфлоу|smart flow', trinity:'тринити|гармония|trinity'
  };
  const norm = s => s.toLowerCase().replaceAll('ё','е').replace(/[^а-яa-z0-9σ]+/g,' ').trim();
  function controls() {
    const layers = all('#options label.u2-layer-tile').map(label => {
      const cb = $('input[type=checkbox]', label);
      return {id:cb.id, name:$('.u2-lt-title', label).textContent, description:label.title,
        on:() => cb.checked, set(value) {
          if (cb.checked === value) return;
          cb.checked = value;
          cb.dispatchEvent(new Event('change', {bubbles:true}));
        }};
    });
    const systems = all('#u2IndPane [data-ind]').map(card => ({
      id:card.dataset.ind, name:$('.u2-ind-title',card).textContent, system:true,
      description:$('.u2-ind-desc',card).textContent,
      hud:() => all('.u2-ind-kv, .u2-ind-note',card).map(row => [...row.children].map(x=>x.textContent).join(' ') || row.textContent).join(' · '),
      on:() => card.classList.contains('is-on'),
      set(value) { if (this.on() !== value) $('.u2-ind-toggle',card).click(); }
    }));
    return [...layers,...systems];
  }
  const groups = [
    ['Ложный пробой',['sweep','events']],['Структура SMC',['bos','liq']],
    ['Объём и ход',['vol','thsP4Ladder']],['Магнет',['thsP6LiqZones','thsP6LiqHeatmap','thsP6LiqProfile']]
  ];
  const undo = [];
  function remember(list) {
    const {coin,tf} = api.getState();
    undo.push({coin,tf, enabled:list.filter(x=>x.on()).map(x=>x.id)});
    if (undo.length > 15) undo.shift();
  }
  function navigate(coin, tf) {
    const select = $('#coin');
    if (coin && coin !== api.getState().coin) {
      select.value = coin;
      select.dispatchEvent(new Event('change',{bubbles:true}));
    }
    if (tf && tf !== api.getState().tf) $('#periods [data-t="'+tf+'"]').click();
    updateContext();
  }
  function updateContext() {
    const {coin,tf} = api.getState();
    $('.ai-context',pane).textContent = coin+' · '+tf.toUpperCase()+(reminder?' ◷':'');
    $('[data-do="undo"]',pane).disabled = !undo.length;
  }
  const coins = {биткоин:'BTC',биткоина:'BTC',биток:'BTC',эфир:'ETH',эфириум:'ETH',эфира:'ETH',солана:'SOL',солану:'SOL',пендл:'PENDLE',рипл:'XRP'};
  const frames = [
    ['15m',/^(15|пятнадцать) *(м|m|минут|мин)$/],
    ['1h',/^(час|часовик|часовике|(1|один) *(час|ч|h))$/],
    ['4h',/^((4|четыре|четырех) *(ч|h|часа|часах|часовой)|четырехчасовик)$/],
    ['1d',/^(день|дневка|дневку|дневной|сутки|1 *(д|d|день))$/]
  ];
  function parse(text,list) {
    // Match complete phrases, longest first. Never toggle on partial text or an unknown ticker.
    const dict = [];
    for (const x of list) {
      const aliases = [x.name,...(synonyms[x.id]||'').split('|')];
      if (x.id.startsWith('ema')) aliases.push(x.id, 'ема '+x.id.slice(3), 'ема'+x.id.slice(3));
      for (const name of aliases) if (name) dict.push([norm(name),[x.id]]);
    }
    for (const [name,ids] of groups) dict.push([norm(name),ids]);
    dict.push(['magnet',groups[3][1]],['системы',list.filter(x=>x.system).map(x=>x.id)],
      ['все слои',list.filter(x=>!x.system).map(x=>x.id)],['слои',list.filter(x=>!x.system).map(x=>x.id)]);
    const tickers = new Map(all('#coin option').map(o=>[norm(o.value),o.value]));
    const words = text.split(' ');
    const targets = new Set();
    let coin, tf;
    for (let n=0;n<words.length;) {
      if (['и','на','а','теперь','график','монету','таймфрейм','пожалуйста','поставь','включи','открой','покажи','переключи','добавь','оставь','только','убери','выключи','скрой','отключи'].includes(words[n])) { n++; continue; }
      let end = words.length;
      for (;end>n;end--) {
        const part = words.slice(n,end).join(' ');
        const frame = frames.find(([,test])=>test.test(part));
        const item = dict.find(([key])=>key===part);
        if (frame && !tf) tf = frame[0];
        else if (item && item[1].length) item[1].forEach(id=>targets.add(id));
        else if (!coin && (n>0 || words.length===1) && end===n+1 && tickers.has(coins[part]?.toLowerCase() || part)) {
          coin = tickers.get(coins[part]?.toLowerCase() || part);
        } else continue;
        break;
      }
      if (end===n) return null;
      n=end;
    }
    const chosen = list.filter(x=>targets.has(x.id));
    return chosen.length===targets.size && (coin || tf || chosen.length) ? {coin,tf,chosen} : null;
  }

  let reminder;
  function magnet() {
    const state = api.getState();
    const {coin,tf,bars,periods} = state;
    const fresh = bars.length && Date.now()/1000 - bars.at(-1).time < periods[tf]+90;
    const model = fresh && window.__THS_P6_MAGNET__?.computeForState(state);
    const amount = n => Math.round(n).toLocaleString('ru-RU')+' $';
    const summary = model && Number.isFinite(model.totalLongs) && Number.isFinite(model.totalShorts)
      ? 'Расчёт MAGNET в пределах ±10% от цены. Лонги '+amount(model.totalLongs)+', шорты '+amount(model.totalShorts)+'. Это оценка зон, а не прошедшие ликвидации.'
      : 'Нет свежей оценки MAGNET.';
    reply(coin+' · '+tf+'. '+summary,[
      ['Показать зоны','Зоны'],['Показать профиль','Профиль'],
      ...(reminder ? [['Остановить сводки','Останови сводки']] :
        [5,15,30].map(n=>['Сводка каждые '+n+' мин','Сводка каждые '+n+' минут']))
    ]);
  }
  function stopReminder() {
    clearInterval(reminder);
    reminder = null;
    updateContext();
  }
  function analyze(q) {
    const {coin,tf,bars,data,periods} = api.getState();
    const retry = [['Обновить обзор','Обзор']];
    if (!data?.last || !bars.length || Date.now()/1000 - data.last.time >= 2*periods[tf] + 90) {
      return reply('Для разбора нужны свежие закрытые свечи '+coin+' · '+tf+'. Проверьте поток данных.',retry);
    }
    const fmt = api.fmt;
    const closeTime = new Date((data.last.time + periods[tf])*1000).toISOString().slice(11,16);
    const title = coin+' · '+tf+' · закрытие в '+closeTime+' UTC · '+fmt(data.last.close);
    const range = 'Диапазон '+fmt(data.low)+' — '+fmt(data.high);
    const direction = data.regime+' · ADX '+data.adx.toFixed(1);
    const vector = $('.ths-p7-vstat > b')?.textContent;
    const cancel = $('.ths-p7-vinv b')?.textContent;
    const horizon = $('.ths-p7-hbtn.is-active .ths-p7-h-tf')?.textContent;
    const forecast = vector ? 'Вектор THS '+(horizon||'')+' · '+vector+(cancel?' · отмена '+cancel:'') : '';
    if (/вектор|отмен|цел/.test(q)) {
      return reply(forecast || 'Вектор ещё не рассчитан. Дождитесь загрузки данных.',
        [['Показать вектор','Вектор'],['Лесенка хода','Ход']]);
    }
    if (/уров|диапазон/.test(q)) return reply(title+'. '+range+'. Возврат после выхода — '+data.back+'.',[['Показать уровни','Уровни']]);
    const cards = [[range+'  ›','Уровни'],['Возврат после выхода · '+data.back+'  ›','Возврат']];
    if (forecast) cards.push([forecast+'  ›','Вектор']);
    const last = data.last;
    cards.push(['Свеча · минимум '+fmt(last.low)+' · максимум '+fmt(last.high)+'  ›','Импульс']);
    if (Number.isFinite(last.volume)) cards.push(['Объём свечи · '+fmt(last.volume)+'  ›','Объём']);
    reply(title+'. '+direction+'. Выберите карточку, чтобы показать слой.',cards);
  }
  function run(raw) {
    const text = raw.trim();
    const q = norm(text).replace(/^(астра|astra) /,'');
    if (!q) return;
    message(text,true);
    const list = controls();
    const systems = list.filter(x=>x.system);
    if (/^(баланс (магнет|magnet)|сколько лонгов и шортов|сводка)$/.test(q)) return magnet();
    if (q==='останови сводки') {
      stopReminder();
      return reply('Сводки отключены.');
    }
    const interval = q.match(/^(?:сводка|напоминай) каждые (5|15|30) мин(?:ут)?$/);
    if (interval) {
      stopReminder();
      reminder = setInterval(()=>{ if (!document.hidden && !listening && !pane.hidden) magnet(); }, Number(interval[1])*60000);
      updateContext();
      return reply('Сводка MAGNET каждые '+interval[1]+' мин для открытой монеты, пока вкладка видима и панель открыта. Для озвучивания включите звук.',[['Остановить сводки','Останови сводки']]);
    }
    const buttons = xs => xs.map(x=>[(x.on()?'✓ ':'')+x.name, (x.on()?'Выключи ':'Включи ')+x.name]);
    if (/^(помощь|команды|справка|что ты умеешь)$/.test(q)) {
      return reply('Назовите монету, период или слой. Можно сказать «Оставь только Тринити и уровни» или «Верни как было». Команды выполняются по правилам в браузере. Прогнозы THS — расчётные ориентиры.',[
        ['Открой биткоин на 4 часах','Открой биткоин на 4 часах'],['Все слои','Слои'],['Чистый график','Чистый график']]);
    }
    if (/^(что включено|что активно|какие системы сейчас активны|активные слои)$/.test(q)) {
      const active = list.filter(x=>x.on() && (!q.includes('системы') || x.system));
      return reply(active.length?'Сейчас включены. Нажмите, чтобы скрыть.':'Слои и индикаторы не выбраны.',buttons(active),true);
    }
    if (/^(слои|все слои|покажи список слоев)$/.test(q)) return reply('Слои графика · ✓ включено на момент запроса',buttons(list.filter(x=>!x.system)),true);
    if (/^(системы|системы тхс|системы ths|индикаторы)$/.test(q)) {
      return reply('Наборы THS и индикаторы. Выберите нужный инструмент.',[
        ['Ложный пробой','Ложный пробой'],['Структура SMC','Структура SMC'],
        ['Лесенка хода','Ход'],['Расчётные SL/TP','SL / TP'],...buttons(systems)
      ],true);
    }
    if (/^(обзор|разбор графика|что интересного( сейчас)?|что сейчас|что происходит|какая сейчас фаза рынка|анализ( монеты)?|где (ближайшие )?(уровни|цели|отмена сценария)|куда направлен вектор|что показывает вектор)$/.test(q)) return analyze(q);
    if (/^(верни как было|назад|отмена|отмени|верни предыдущие настройки графика)$/.test(q)) {
      const prev = undo.pop();
      if (!prev) return reply('Пока нет команд для отмены.');
      navigate(prev.coin,prev.tf);
      list.forEach(x=>x.set(prev.enabled.includes(x.id)));
      updateContext();
      return reply('Вернула предыдущие настройки графика.');
    }
    const impulse = /^(покажи |открой |включи )?импульсы и систем+ы$/.test(q);
    const clean = /^(чистый график|очисти(ть)? график|убери все|выключи все)$/.test(q);
    const explain = /^(что показывает|объясни|расскажи про) /.test(q);
    const parsed = clean ? {chosen:list} : parse(impulse?'импульсы':q.replace(/^(что показывает|объясни|расскажи про) /,''), list);
    const hide = clean || /(^| )(убери|выключи|отключи|скрой)( |$)/.test(q);
    const only = /(^| )только( |$)/.test(q);
    if (!parsed || (only && !parsed.chosen.length) ||
        (hide && (!parsed.chosen.length || /(^| )(покажи|включи|оставь|добавь)( |$)/.test(q)))) {
      return reply('Не распознала команду целиком. График не меняла.',[['Примеры команд','Помощь'],['Доступные слои','Слои']]);
    }
    const {chosen,coin,tf} = parsed;
    if (explain) {
      const x = chosen[0];
      if (!x) return reply('Укажите название слоя или системы.');
      const hud = x.system && x.on() && api.getState().bars.length && x.hud();
      return reply(x.name+' · '+(hud || x.description), [['Показать на графике',x.name]]);
    }
    const before = api.getState();
    const changes = list.filter(x=>chosen.includes(x)?x.on()===hide:only && x.on());
    if (changes.length || coin && coin!==before.coin || tf && tf!==before.tf) remember(list);
    navigate(coin,tf);
    changes.forEach(x=>x.set(chosen.includes(x) && !hide));
    updateContext();
    if (impulse) return reply('Включила импульсы старшего таймфрейма. Какую систему показать?',systems.map(x=>[x.name,x.name]),true);
    const state = api.getState();
    const name = chosen.map(x=>x.name).join(', ');
    const result = clean?'График очищен от слоёв и индикаторов.':
      chosen.length ? (hide?'Скрыто · ':only?'Оставила только · ':'Включено · ')+name : '';
    reply(state.coin+' · '+state.tf+'  '+result,chosen.length===1 && !hide?
      [['Что показывает '+chosen[0].name+'?', 'Объясни '+chosen[0].name]]:[]);
  }

  function stopMic() {
    const session = listening;
    listening = null;
    session?.abort();
    mic.setAttribute('aria-pressed','false');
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
      status.textContent = event.error==='not-allowed'?'Разрешите микрофон в настройках браузера.':'Речь не распознана. Повторите или напишите команду.';
    };
    session.onend = () => { if (listening === session) stopMic(); };
    try {
      listening = session;
      session.start();
      status.textContent = 'Слушаю… Нажмите ещё раз для отмены.';
      mic.setAttribute('aria-pressed','true');
    } catch { stopMic(); status.textContent = 'Не удалось включить микрофон.'; }
  }
  function open(show) {
    if (show && terminal.hidden) $('#chartTab').click();
    pane.hidden = !show;
    terminal.classList.toggle('ai-open',show);
    trigger.setAttribute('aria-expanded',show);
    if (show) {
      updateContext();
      if (!log.childElementCount) ideas();
      if (matchMedia('(pointer:fine)').matches) input.focus({preventScroll:true});
    } else {
      stopMic();
      stopReminder();
      silence();
      trigger.focus({preventScroll:true});
    }
    window.dispatchEvent(new Event('resize'));
  }
  trigger.onclick = () => open(pane.hidden);
  $('#scanTab').addEventListener('click',()=>{ if (!pane.hidden) open(false); });
  window.addEventListener('ths:pair-changing',updateContext);
  window.addEventListener('ths:painted',updateContext);
  $('form',pane).onsubmit = event => {
    event.preventDefault();
    stopMic();
    run(input.value);
    input.value = '';
  };
  pane.addEventListener('click',event=>{
    const button = event.target.closest('button');
    if (!button) return;
    if (button.dataset.command) { stopMic(); run(button.dataset.command); }
    switch (button.dataset.do) {
      case 'close': open(false); break;
      case 'mic': listen(); break;
      case 'clear': stopMic(); silence(); log.replaceChildren(); ideas(); break;
      case 'undo': stopMic(); run('Назад'); break;
      case 'ideas': ideas(); break;
      case 'voice':
        silence();
        speaking = !speaking;
        voice.setAttribute('aria-pressed',speaking);
        try { localStorage.setItem('ths.ai.voice',speaking?'1':'0'); } catch {}
        if (speaking) speak('Озвучивание включено.');
        break;
    }
  });
  document.addEventListener('keydown',event=>{
    if (!pane.hidden && event.key==='Escape') { event.stopPropagation(); open(false); }
  },true);
})();
