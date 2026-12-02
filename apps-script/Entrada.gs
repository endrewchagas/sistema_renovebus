/** Entrada do Apps Script. A configuração deste ambiente fica nas propriedades do projeto. */
function doGet() {
  const p = PropertiesService.getScriptProperties();
  if (!p.getProperty('RB_INSTALLED_AT')) {
    return HtmlService.createHtmlOutput('<p>Ambiente aguardando inicialização pelo administrador.</p>');
  }
  let html = carregarTextoPrivadoRenoveBus_(p.getProperty('RB_HTML_FILE'), p.getProperty('RB_HTML_SHA256'));
  html = html.replace('<!--RB_BOOTSTRAP-->', '');
  return HtmlService.createHtmlOutput(html)
    .setTitle('Workflow de Venda de Veículos Desmobilizados')
    .addMetaTag('viewport', 'width=device-width, initial-scale=1');
}

function laudoApi(requisicao) {
  return carregarSistemaRenoveBus_().dispatch(requisicao);
}

function laudoConsultas(requisicoes) {
  return carregarSistemaRenoveBus_().readBatch(requisicoes);
}

function instalarRenoveBus() {
  exigirProprietarioRenoveBus_();
  return carregarSistemaRenoveBus_().install();
}

function diagnosticarRenoveBus() {
  exigirProprietarioRenoveBus_();
  return carregarSistemaRenoveBus_().diagnose();
}

function processarRotinasRenoveBus() {
  exigirProprietarioRenoveBus_();
  return carregarSistemaRenoveBus_().scheduled();
}

function carregarSistemaRenoveBus_() {
  const p = PropertiesService.getScriptProperties();
  const fonte = carregarTextoPrivadoRenoveBus_(p.getProperty('RB_RUNTIME_FILE'), p.getProperty('RB_RUNTIME_SHA256'));
  const digest = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, fonte, Utilities.Charset.UTF_8)
    .map(b => (b + 256).toString(16).slice(-2)).join('');
  if (digest !== p.getProperty('RB_RUNTIME_SHA256')) throw new Error('A integridade do código não corresponde à versão instalada.');
  return eval(fonte + '\n;RenoveBus;');
}

/** Caches only immutable application code, before adding any user's session. */
function carregarTextoPrivadoRenoveBus_(id, assinatura) {
  if (!id) throw new Error('Arquivo da aplicação não configurado.');
  const key = 'rb-asset-v1:' + id + ':' + (assinatura || 'file');
  let cache;
  try {
    cache = CacheService.getUserCache();
    const n = Number(cache.get(key));
    if (n > 0 && n <= 200) {
      const keys = Array.from({length:n}, (_,i) => key + ':' + i), parts = cache.getAll(keys);
      if (keys.every(k => typeof parts[k] === 'string')) return keys.map(k => parts[k]).join('');
    }
  } catch (_) { /* An evicted cache falls back to the private Drive file. */ }
  const text = DriveApp.getFileById(id).getBlob().getDataAsString();
  try {
    const chunks = {}, n = Math.ceil(text.length / 20000);
    if (cache && n > 0 && n <= 200) {
      for (let i=0; i<n; i++) chunks[key + ':' + i] = text.slice(i*20000,(i+1)*20000);
      cache.putAll(chunks,600); cache.put(key,String(n),600);
    }
  } catch (_) { /* Caching is optional and never prevents opening the system. */ }
  return text;
}

/** Mantém os serviços declarados para a revisão das permissões pelo Google. */
function servicosUtilizadosRenoveBus_() {
  SpreadsheetApp.getActiveSpreadsheet();
  DriveApp.getRootFolder();
  ScriptApp.getProjectTriggers();
  Session.getActiveUser().getEmail();
}

/** A execução como proprietário nunca substitui a identidade de manutenção. */
function exigirProprietarioRenoveBus_() {
  const owner = PropertiesService.getScriptProperties().getProperty('RB_OWNER_EMAIL');
  const active = String(Session.getActiveUser().getEmail() || '').toLowerCase();
  if (!owner || active !== owner) throw new Error('Operação de manutenção restrita ao proprietário.');
}
