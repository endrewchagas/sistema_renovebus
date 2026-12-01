/** Entrada do Apps Script. A configuração deste ambiente fica nas propriedades do projeto. */
function doGet() {
  const p = PropertiesService.getScriptProperties();
  if (!p.getProperty('RB_INSTALLED_AT')) {
    return HtmlService.createHtmlOutput('<p>Ambiente aguardando inicialização pelo administrador.</p>');
  }
  return HtmlService.createHtmlOutput(DriveApp.getFileById(p.getProperty('RB_HTML_FILE')).getBlob().getDataAsString())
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
  return carregarSistemaRenoveBus_().install();
}

function diagnosticarRenoveBus() {
  return carregarSistemaRenoveBus_().diagnose();
}

function processarRotinasRenoveBus() {
  return carregarSistemaRenoveBus_().scheduled();
}

function carregarSistemaRenoveBus_() {
  const p = PropertiesService.getScriptProperties();
  const fonte = DriveApp.getFileById(p.getProperty('RB_RUNTIME_FILE')).getBlob().getDataAsString();
  const digest = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, fonte, Utilities.Charset.UTF_8)
    .map(b => (b + 256).toString(16).slice(-2)).join('');
  if (digest !== p.getProperty('RB_RUNTIME_SHA256')) throw new Error('A integridade do código não corresponde à versão instalada.');
  return eval(fonte + '\n;RenoveBus;');
}

/** Mantém os serviços declarados para a revisão das permissões pelo Google. */
function servicosUtilizadosRenoveBus_() {
  SpreadsheetApp.getActiveSpreadsheet();
  DriveApp.getRootFolder();
  ScriptApp.getProjectTriggers();
  Session.getActiveUser().getEmail();
}
