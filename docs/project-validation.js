/* Shared project contract for the editor. Rendering/layout/assets are checked by Python. */
(function(root, factory) {
  if (typeof module !== 'undefined' && module.exports) module.exports = factory(require('./project-rules.js'));
  else root.AVSProject = factory(root.AVS_RULES);
})(typeof globalThis !== 'undefined' ? globalThis : this, function(rules) {
  'use strict';
  if (!rules) throw new Error('Не завантажено правила сценарію.');
  const own = (obj, key) => Object.prototype.hasOwnProperty.call(obj, key);
  const object = value => value !== null && typeof value === 'object' && !Array.isArray(value);
  const chars = value => Array.from(value).length;
  const bytes = value => new TextEncoder().encode(value).length;
  const slugValid = value => typeof value === 'string' && /^[a-zA-Z0-9_-]{1,80}$/.test(value);
  function fail(message) { throw new Error(message); }
  function unicode(value) {
    for (let index = 0; index < value.length; index++) {
      const unit = value.charCodeAt(index);
      if (unit >= 0xD800 && unit <= 0xDBFF) {
        const next = value.charCodeAt(index + 1);
        if (!(next >= 0xDC00 && next <= 0xDFFF)) fail('JSON містить некоректну Unicode-послідовність.');
        index++;
      } else if (unit >= 0xDC00 && unit <= 0xDFFF) fail('JSON містить некоректну Unicode-послідовність.');
    }
  }
  function text(value, field, limit, required) {
    if (typeof value !== 'string') fail(field + ': очікується текст.');
    if (required && !value.trim()) fail(field + ': додай текст.');
    if (chars(value) > limit) fail(field + ': максимум ' + limit + ' символів.');
    return value;
  }
  function pathValid(value) {
    return typeof value === 'string' && chars(value) <= rules.max_path_chars &&
      (!value || (!value.startsWith('/') && !value.includes('\\') && !value.includes(':') &&
      !value.split('/').some(part => part === '..' || part === '.' || part === '') && !/[\u0000-\u001f\u007f]/.test(value)));
  }
  function jsonCopy(value) {
    const pending = [value], seen = new Set();
    while (pending.length) {
      const item = pending.pop();
      if (typeof item === 'string') { unicode(item); continue; }
      if (item === null || typeof item === 'boolean') continue;
      if (typeof item === 'number') { if (!Number.isFinite(item)) fail('JSON містить нескінченне або некоректне число.'); continue; }
      if (typeof item !== 'object') fail('Сценарій має містити лише JSON-дані.');
      if (!Array.isArray(item) && Object.prototype.toString.call(item) !== '[object Object]') fail('Сценарій має містити лише JSON-об’єкти.');
      if (seen.has(item)) continue;
      seen.add(item);
      for (const [key, child] of Object.entries(item)) { unicode(key); pending.push(child); }
    }
    let encoded;
    try { encoded = JSON.stringify(value); } catch (_) { fail('Не вдалося прочитати JSON-структуру.'); }
    if (typeof encoded !== 'string' || bytes(encoded) > rules.max_json_bytes) fail('JSON перевищує ліміт ' + rules.max_json_bytes + ' байтів.');
    return JSON.parse(encoded);
  }
  function soundtrack(config) {
    if (!own(config, 'soundtrack')) return undefined;
    const value = config.soundtrack;
    if (!object(value) || !rules.music_styles.includes(value.style)) fail('Невідомий стиль музики.');
    const volume = own(value, 'volume') ? value.volume : 0.2;
    if (typeof volume !== 'number' || !Number.isFinite(volume) || volume < 0 || volume > 1) fail('Гучність музики: число від 0 до 1.');
    return {...value, style:value.style, volume};
  }
  function normalize(config, options) {
    options = options || {};
    if (!object(config)) fail('Очікується JSON-об’єкт сценарію.');
    const value = jsonCopy(config);
    if (own(value, 'schema_version') && (typeof value.schema_version !== 'number' || value.schema_version !== rules.schema_version)) fail('Непідтримувана версія формату сценарію.');
    text(value.title, 'Назва відео', rules.max_title_chars, true);
    if (!Array.isArray(value.scenes) || !value.scenes.length || value.scenes.length > rules.max_scenes) fail('Потрібно від 1 до ' + rules.max_scenes + ' сцен.');
    if (own(value, 'music') && !pathValid(value.music)) fail('Музика: потрібен відносний шлях до файла в папці проєкту.');
    if (options.slug !== undefined && !slugValid(options.slug)) fail('Ідентифікатор: лише латинські літери, цифри, дефіс або підкреслення.');
    let total = 0;
    value.scenes.forEach((scene, index) => {
      const label = 'Сцена ' + (index + 1);
      if (!object(scene)) fail(label + ': очікується об’єкт.');
      if (!own(scene, 'title')) scene.title = value.title;
      if (!own(scene, 'narration')) scene.narration = '';
      if (!own(scene, 'seconds')) scene.seconds = 8;
      text(scene.title, label + ', заголовок', rules.max_scene_title_chars, true);
      text(scene.narration, label + ', текст озвучення', rules.max_narration_chars, false);
      if (own(scene, 'caption')) text(scene.caption, label + ', субтитри', rules.max_caption_chars, false);
      else text(scene.narration, label + ', субтитри', rules.max_caption_chars, false);
      if (typeof scene.seconds !== 'number' || !Number.isFinite(scene.seconds) || scene.seconds < rules.min_scene_seconds || scene.seconds > rules.max_scene_seconds) fail(label + ': тривалість від ' + rules.min_scene_seconds + ' до ' + rules.max_scene_seconds + ' секунд.');
      total += scene.seconds;
      for (const key of ['image', 'audio']) if (own(scene, key) && !pathValid(scene[key])) fail(label + ', ' + key + ': потрібен відносний шлях до матеріалу в папці проєкту.');
      if (own(scene, 'diagram') && (typeof scene.diagram !== 'string' || !rules.diagram_ids.includes(scene.diagram))) fail(label + ': невідома наукова схема.');
      if (own(scene, 'storyboard')) {
        if (typeof scene.storyboard !== 'string' || !(rules.storyboard_ids || []).includes(scene.storyboard)) fail(label + ': невідоме розкадрування.');
        if (!Number.isInteger(scene.story_step) || scene.story_step < 0 || scene.story_step > 5) fail(label + ': крок розкадрування має бути цілим числом від 0 до 5.');
      } else if (own(scene, 'story_step')) fail(label + ': перед кроком розкадрування вкажи storyboard.');
    });
    if (total > rules.max_total_seconds + 1e-9) fail('Загальна тривалість перевищує ' + rules.max_total_seconds + ' секунд. Розділи матеріал на уроки.');
    if (options.preview && total > rules.max_preview_seconds + 1e-9) fail('Preview обмежено ' + rules.max_preview_seconds + ' секундами. Скороти сценарій або вибери Full HD для перевірки повного уроку.');
    if (own(value, 'soundtrack')) value.soundtrack = soundtrack(value);
    // Defaults add a few bytes; validate the final serialized contract too.
    return jsonCopy(value);
  }
  function parse(source, options) {
    if (typeof source !== 'string' || bytes(source) > rules.max_json_bytes) fail('Файл JSON перевищує ліміт ' + rules.max_json_bytes + ' байтів.');
    let value;
    try { value = JSON.parse(source); } catch (_) { fail('Файл містить неправильний JSON.'); }
    return normalize(value, options);
  }
  function editCaption(scene, value) {
    if (own(scene, 'caption')) scene.caption = value;
    else scene.narration = value;
  }
  function chooseDiagram(scene, value) {
    if (!rules.diagram_ids.includes(value)) fail('Невідома наукова схема.');
    delete scene.storyboard;
    delete scene.story_step;
    if (value === 'auto') delete scene.diagram;
    else scene.diagram = value;
  }
  return Object.freeze({normalize, parse, soundtrack, slugValid, pathValid, bytes, chars, editCaption, chooseDiagram, rules});
});
