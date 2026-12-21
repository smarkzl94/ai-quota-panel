'use strict';

const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const vscode = require('vscode');
const ark = require('./arkApi');
const minimax = require('./minimaxApi');
const kimi = require('./kimiApi');
const balance = require('./balanceApi');
const {
  DEFAULT_VISIBLE,
  GROUPS,
  PROVIDERS,
  PROVIDER_IDS,
  PROVIDER_MAP,
} = require('./providers');

const VIEW_ID = 'aiQuotaSidebar.view';
const PLAN_TYPES = new Set(['auto', 'agent', 'coding']);
const SECRET_PREFIX = 'aiQuota';

function secretKey(providerId, field) {
  return `${SECRET_PREFIX}.${providerId}.${field}`;
}

async function storedSecret(secrets, providerId, field) {
  try {
    const value = await secrets.get(secretKey(providerId, field));
    return typeof value === 'string' ? value.trim() : '';
  } catch {
    return '';
  }
}

async function arkCredentials(secrets) {
  const config = vscode.workspace.getConfiguration('arkPlanUsage');
  const [accessKey, secretKey, sessionToken] = await Promise.all([
    storedSecret(secrets, 'ark', 'accessKey'),
    storedSecret(secrets, 'ark', 'secretKey'),
    storedSecret(secrets, 'ark', 'sessionToken'),
  ]);
  return {
    accessKey: accessKey
      || String(config.get('arkAccessKey') || process.env.VOLC_ACCESS_KEY || process.env.VOLC_ACCESSKEY || '').trim(),
    secretKey: secretKey
      || String(config.get('arkSecretKey') || process.env.VOLC_SECRET_KEY || process.env.VOLC_SECRETKEY || '').trim(),
    sessionToken: sessionToken
      || String(process.env.VOLC_SESSION_TOKEN || process.env.VOLC_SECURITY_TOKEN || '').trim(),
  };
}

async function minimaxCredentials(secrets, providerId) {
  const config = vscode.workspace.getConfiguration('minimaxStatus');
  const field = providerId === 'minimaxGlobal' ? 'globalToken' : 'token';
  const stored = await storedSecret(secrets, providerId, 'token');
  const legacy = providerId === 'minimaxGlobal'
    ? String(config.get('overseasToken') || '').trim()
    : String(config.get('token') || '').trim();
  return { token: stored || legacy };
}

async function kimiCnCredentials(secrets) {
  const config = vscode.workspace.getConfiguration('kimiCompanion');
  const ownConfig = vscode.workspace.getConfiguration('aiQuota');
  const webToken = await storedSecret(secrets, 'kimiCn', 'webToken');
  return {
    configuredHome: String(ownConfig.get('kimiHome') || config.get('kimiHome') || '').trim(),
    webToken: webToken || String(config.get('webToken') || '').trim(),
  };
}

async function credentialStatus(secrets) {
  const status = {};
  for (const provider of PROVIDERS) {
    const entry = {};
    for (const field of provider.credentials) {
      entry[field.name] = Boolean(await storedSecret(secrets, provider.id, field.name));
    }
    status[provider.id] = entry;
  }
  return status;
}

class QuotaViewProvider {
  constructor(extensionUri, secrets) {
    this.extensionUri = extensionUri;
    this.secrets = secrets;
    this.view = undefined;
    this.visible = false;
    this.activeProvider = 'ark';
    this.visibleProviders = new Set(DEFAULT_VISIBLE);
    this.states = Object.fromEntries(PROVIDER_IDS.map((provider) => [provider, {
      data: null,
      error: '',
      loading: false,
    }]));
    this.requestSeq = Object.fromEntries(PROVIDER_IDS.map((provider) => [provider, 0]));
  }

  resolveWebviewView(webviewView) {
    this.view = webviewView;
    this.visible = webviewView.visible;
    webviewView.webview.options = { enableScripts: true };
    webviewView.webview.html = this.getHtml(webviewView.webview);

    webviewView.onDidChangeVisibility(() => {
      this.visible = webviewView.visible;
    });

    webviewView.webview.onDidReceiveMessage(async (message) => {
      if (message.type === 'ready') {
        await this.postConfig();
        for (const provider of this.visibleProviders) {
          this.postState(provider);
          void this.refresh(provider);
        }
      } else if (message.type === 'select') {
        if (!PROVIDER_IDS.includes(message.provider)) {
          return;
        }
        this.activeProvider = message.provider;
        this.postState(message.provider);
        const state = this.states[message.provider];
        const stale = !state.data || Date.now() - state.data.updatedAt > 60000;
        if (stale && !state.loading) {
          void this.refresh(message.provider);
        }
      } else if (message.type === 'refresh') {
        void this.refresh(message.provider || this.activeProvider);
      } else if (message.type === 'refreshAll') {
        for (const provider of this.visibleProviders) {
          void this.refresh(provider);
        }
      } else if (message.type === 'planType' && PLAN_TYPES.has(message.value)) {
        await vscode.workspace
          .getConfiguration('aiQuota')
          .update('planType', message.value, vscode.ConfigurationTarget.Global);
      } else if (message.type === 'saveCredentials') {
        await this.saveCredentials(message.provider, message.values);
      } else if (message.type === 'setVisibleProviders') {
        await this.setVisibleProviders(message.providers);
      }
    });

    webviewView.onDidDispose(() => {
      if (this.view === webviewView) {
        this.view = undefined;
        this.visible = false;
      }
    });
  }

  post(message) {
    if (!this.view) {
      return;
    }
    void this.view.webview.postMessage(message);
  }

  postState(provider) {
    this.post({
      type: 'state',
      provider,
      ...this.states[provider],
    });
  }

  async postConfig() {
    const planType = vscode.workspace
      .getConfiguration('aiQuota')
      .get('planType', 'auto');
    this.post({
      type: 'config',
      planType,
      groups: GROUPS,
      providers: PROVIDERS,
      visibleProviders: [...this.visibleProviders],
      credentialStatus: await credentialStatus(this.secrets),
    });
  }

  async setVisibleProviders(providers) {
    if (!Array.isArray(providers)) {
      return;
    }
    const next = providers.filter((id) => PROVIDER_IDS.includes(id));
    this.visibleProviders = new Set(next);
    await vscode.workspace
      .getConfiguration('aiQuota')
      .update('visibleProviders', next, vscode.ConfigurationTarget.Global);
    for (const provider of PROVIDER_IDS) {
      this.postState(provider);
    }
    await this.postConfig();
    for (const provider of this.visibleProviders) {
      void this.refresh(provider);
    }
  }

  async saveCredentials(providerId, values) {
    const provider = PROVIDER_MAP[providerId];
    if (!provider || !values || typeof values !== 'object') {
      return;
    }
    try {
      for (const field of provider.credentials) {
        const value = values[field.name];
        if (typeof value !== 'string') {
          continue;
        }
        const trimmed = value.trim();
        if (trimmed) {
          await this.secrets.store(secretKey(providerId, field.name), trimmed);
        }
      }
      await this.postConfig();
      this.post({ type: 'credentialsSaved', provider: providerId, ok: true });
      await this.refresh(providerId);
    } catch {
      this.post({
        type: 'credentialsSaved',
        provider: providerId,
        ok: false,
        error: '凭证保存失败，请检查系统密钥链是否可用。',
      });
    }
  }

  async refresh(providerId) {
    if (!PROVIDER_IDS.includes(providerId)) {
      return;
    }
    const provider = PROVIDER_MAP[providerId];
    if (provider.kind === 'unsupported') {
      return;
    }
    this.activeProvider = providerId;
    const state = this.states[providerId];
    const seq = ++this.requestSeq[providerId];
    state.loading = true;
    state.error = '';
    this.postState(providerId);

    try {
      let data;
      if (providerId === 'ark') {
        const credentials = await arkCredentials(this.secrets);
        if (!credentials.accessKey || !credentials.secretKey) {
          throw new Error('未配置火山引擎 AK/SK。请点击“API 设置”填写。');
        }
        const planType = vscode.workspace
          .getConfiguration('aiQuota')
          .get('planType', 'auto');
        data = await ark.fetchUsage({ ...credentials, planType });
      } else if (providerId === 'minimaxCn' || providerId === 'minimaxGlobal') {
        const credentials = await minimaxCredentials(this.secrets, providerId);
        data = await minimax.fetchUsage({
          token: credentials.token,
          region: providerId === 'minimaxGlobal' ? '国际' : '国内',
        });
      } else if (providerId === 'kimiCn') {
        const credentials = await kimiCnCredentials(this.secrets);
        data = await kimi.fetchUsage(credentials);
      } else {
        const apiKey = await storedSecret(this.secrets, providerId, 'apiKey');
        if (!apiKey) {
          throw new Error(`未找到 ${PROVIDER_MAP[providerId]?.name || providerId} 的 API Key。请点击“API 设置”填写。`);
        }
        data = await balance.fetchUsage(providerId, { apiKey });
      }

      if (seq !== this.requestSeq[providerId]) {
        return;
      }
      state.data = { ...data, updatedAt: Date.now() };
      state.error = '';
    } catch (error) {
      if (seq !== this.requestSeq[providerId]) {
        return;
      }
      state.error = error?.message || String(error);
    } finally {
      if (seq === this.requestSeq[providerId]) {
        state.loading = false;
        this.postState(providerId);
      }
    }
  }

  getHtml(webview) {
    const nonce = crypto.randomBytes(16).toString('hex');
    const scriptUri = webview.asWebviewUri(
      vscode.Uri.joinPath(this.extensionUri, 'media', 'main.js'),
    );
    const template = fs.readFileSync(
      path.join(this.extensionUri.fsPath, 'media', 'view.html'),
      'utf8',
    );
    return template
      .replaceAll('{{nonce}}', nonce)
      .replaceAll('{{cspSource}}', webview.cspSource)
      .replaceAll('{{scriptUri}}', scriptUri.toString());
  }
}

function activate(context) {
  const provider = new QuotaViewProvider(context.extensionUri, context.secrets);
  const config = vscode.workspace.getConfiguration('aiQuota');
  const saved = config.get('visibleProviders');
  provider.visibleProviders = new Set(
    Array.isArray(saved) && saved.length > 0 ? saved : DEFAULT_VISIBLE,
  );

  context.subscriptions.push(
    vscode.window.registerWebviewViewProvider(VIEW_ID, provider, {
      webviewOptions: { retainContextWhenHidden: true },
    }),
  );

  context.subscriptions.push(
    vscode.commands.registerCommand('aiQuotaSidebar.refresh', () => {
      void provider.refresh(provider.activeProvider);
    }),
    vscode.commands.registerCommand('aiQuotaSidebar.refreshAll', () => {
      for (const id of provider.visibleProviders) {
        void provider.refresh(id);
      }
    }),
  );

  let timer;
  const restartTimer = () => {
    if (timer) {
      clearInterval(timer);
      timer = undefined;
    }
    const minutes = vscode.workspace
      .getConfiguration('aiQuota')
      .get('refreshIntervalMinutes', 5);
    if (minutes > 0) {
      timer = setInterval(() => {
        if (provider.view && provider.visible) {
          for (const id of provider.visibleProviders) {
            void provider.refresh(id);
          }
        }
      }, minutes * 60 * 1000);
    }
  };
  restartTimer();

  context.subscriptions.push({
    dispose: () => {
      if (timer) {
        clearInterval(timer);
      }
    },
  });

  context.subscriptions.push(
    vscode.workspace.onDidChangeConfiguration((event) => {
      if (event.affectsConfiguration('aiQuota.refreshIntervalMinutes')) {
        restartTimer();
      }
      if (event.affectsConfiguration('aiQuota.planType')) {
        void provider.postConfig();
      }
      if (provider.view) {
        if (
          event.affectsConfiguration('aiQuota.planType')
          || event.affectsConfiguration('arkPlanUsage')
        ) {
          void provider.refresh('ark');
        }
        if (event.affectsConfiguration('minimaxStatus')) {
          void provider.refresh('minimaxCn');
          void provider.refresh('minimaxGlobal');
        }
        if (
          event.affectsConfiguration('kimiCompanion')
          || event.affectsConfiguration('aiQuota.kimiHome')
        ) {
          void provider.refresh('kimiCn');
        }
      }
    }),
  );
}

function deactivate() {}

module.exports = { activate, deactivate };
