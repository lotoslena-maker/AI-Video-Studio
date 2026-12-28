/* One versioned local draft. Storage failures never replace the editor's in-memory work. */
(function(root, factory) {
  if (typeof module !== 'undefined' && module.exports) module.exports = factory(require('./project-validation.js'));
  else root.AVSDrafts = factory(root.AVSProject);
})(typeof globalThis !== 'undefined' ? globalThis : this, function(projects) {
  'use strict';
  const KEY = 'ai-video-studio:draft:v1';
  function snapshot(value) {
    if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('Пошкоджена структура чернетки.');
    if (!projects.slugValid(value.slug)) throw new Error('Пошкоджений ідентифікатор чернетки.');
    if (!['true', 'false'].includes(value.quality)) throw new Error('Пошкоджений режим якості чернетки.');
    const project = projects.normalize(value.project);
    if (!Number.isInteger(value.selected) || value.selected < 0 || value.selected >= project.scenes.length) throw new Error('Пошкоджений номер сцени в чернетці.');
    return {project, slug:value.slug, quality:value.quality, selected:value.selected};
  }
  function create(options) {
    let unsaved = false, savedSignature = null;
    const feedback = (message, bad) => { if (options.onStatus) options.onStatus(message, !!bad); };
    function load() {
      try {
        const raw = options.getStorage().getItem(KEY);
        if (raw === null) return {status:'empty'};
        if (projects.bytes(raw) > projects.rules.max_json_bytes + 4096) throw new Error('Чернетка перевищує допустимий розмір.');
        const envelope = JSON.parse(raw);
        if (!envelope || envelope.version !== projects.rules.draft_schema_version) throw new Error('Непідтримувана версія чернетки.');
        const value = snapshot(envelope);
        savedSignature = JSON.stringify(value);
        return {status:'restored', value};
      } catch (error) {
        return {status:'unavailable', error:'Не вдалося відновити локальну чернетку: ' + error.message};
      }
    }
    function save(value) {
      unsaved = true;
      try {
        const checked = snapshot(value), signature = JSON.stringify(checked);
        if (signature !== savedSignature) {
          const envelope = {...checked, version:projects.rules.draft_schema_version, saved_at:new Date().toISOString()};
          options.getStorage().setItem(KEY, JSON.stringify(envelope));
          savedSignature = signature;
        }
        unsaved = false;
        feedback('Чернетку збережено в цьому браузері. JSON і матеріали завантажуй окремо.', false);
        return {saved:true};
      } catch (error) {
        feedback('Є незбережені зміни. ' + error.message + ' Виправ поля або завантаж JSON, щойно перевірка пройде.', true);
        return {saved:false, error:error.message};
      }
    }
    return Object.freeze({load, save, hasUnsaved:() => unsaved});
  }
  return Object.freeze({create, snapshot, key:KEY});
});
