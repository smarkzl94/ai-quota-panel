(function () {
  const vscode = acquireVsCodeApi();
  const saved = vscode.getState() || {};

  const state = {
    planType: 'auto',
    groups: [],
    providers: [],
    visibleProviders: [],
    credentialStatus: {},
    pickerOpen: false,
    collapsed: saved.collapsed && typeof saved.collapsed === 'object' ? saved.collapsed : {},
    byProvider: {},
  };

  function byId(id) {
    return document.getElementById(id);
  }

  function providerDef(id) {
    return state.providers.find((provider) => provider.id === id);
  }

  function section(provider) {
    return document.querySelector(`[data-provider-section="${provider}"]`);
  }

  function field(provider, name) {
    const root = section(provider);
    return root ? root.querySelector(`[data-field="${name}"]`) : null;
  }

  function escapeHtml(value) {
    return String(value == null ? '' : value)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function percentClass(percent) {
    if (percent >= 90) return 'danger';
    if (percent >= 70) return 'warn';
    return 'ok';
  }

  function formatReset(timestamp) {
    if (!timestamp) return '';
    const diff = timestamp - Date.now();
    if (diff <= 0) return '即将重置';
    const days = Math.floor(diff / 86400000);
    const hours = Math.floor((diff % 86400000) / 3600000);
    const minutes = Math.floor((diff % 3600000) / 60000);
    if (days > 0) return `${days} 天 ${hours} 小时后重置`;
    if (hours > 0) return `${hours} 小时 ${minutes} 分后重置`;
    return `${Math.max(1, minutes)} 分钟后重置`;
  }

  function isVisible(providerId) {
    return state.visibleProviders.includes(providerId);
  }

  function renderPicker() {
    const picker = byId('picker');
    picker.classList.toggle('hidden', !state.pickerOpen);
    byId('togglePicker').setAttribute('aria-expanded', String(state.pickerOpen));
    if (!state.pickerOpen) {
      return;
    }

    const groups = state.groups.map((group) => {
      const items = state.providers
        .filter((provider) => provider.group === group.id)
        .sort((a, b) => {
          const aUnsupported = a.kind === 'unsupported';
          const bUnsupported = b.kind === 'unsupported';
          if (aUnsupported !== bUnsupported) {
            return aUnsupported ? 1 : -1;
          }
          return 0;
        });
      if (items.length === 0) {
        return '';
      }
      const rows = items.map((provider) => {
        const unsupported = provider.kind === 'unsupported';
        const checked = isVisible(provider.id) ? ' checked' : '';
        const note = unsupported ? '暂不支持' : '';
        const label = `
          <label class="picker-item${unsupported ? ' disabled' : ''}">
            <input type="checkbox" data-provider-id="${provider.id}"${checked}
              ${unsupported ? ' disabled' : ''}>
            <span class="picker-name">${escapeHtml(provider.name)}</span>
            <span class="picker-note">${escapeHtml(note)}</span>
          </label>`;
        return label;
      }).join('');
      return `
        <div class="picker-group">
          <div class="picker-group-name">${escapeHtml(group.name)}</div>
          ${rows}
        </div>`;
    }).join('');

    picker.innerHTML = `
      <div class="picker-head">
        <span class="picker-title">显示的平台</span>
        <div class="picker-actions">
          <button type="button" data-action="selectAll">全选</button>
          <button type="button" data-action="selectNone">清空</button>
        </div>
      </div>
      ${groups}`;
  }

  function renderShell() {
    const visible = state.providers.filter((provider) => isVisible(provider.id));
    byId('providers').innerHTML = visible.map((provider) => {
      const id = provider.id;
      const name = provider.name;
      const credentialFields = (provider.credentials || []).map((item) => `
        <div class="credential-field">
          <label for="credential-${id}-${item.name}">${escapeHtml(item.label)}</label>
          <input id="credential-${id}-${item.name}" data-credential="${item.name}"
            type="${item.type}" placeholder="${escapeHtml(item.placeholder)}"
            autocomplete="off" spellcheck="false">
        </div>`).join('');
      const unsupported = provider.kind === 'unsupported';
      const planSelect = id === 'ark' ? `
        <select data-field="planType" title="火山引擎套餐类型">
          <option value="auto">自动识别</option>
          <option value="agent">Agent Plan</option>
          <option value="coding">Coding Plan</option>
        </select>` : '';

      return `
      <section class="provider" data-provider-section="${id}">
        <div class="provider-head">
          <button class="provider-toggle" type="button" data-action="toggle"
            aria-expanded="true" aria-controls="provider-body-${id}">
            <span class="chevron" aria-hidden="true">▾</span>
            <span class="provider-name">${escapeHtml(name)}</span>
            <span class="provider-summary" data-field="summary">未加载</span>
          </button>
          <button class="provider-refresh" type="button" data-action="refresh"
            title="刷新${escapeHtml(name)}额度">刷新</button>
        </div>
        <div class="provider-body" id="provider-body-${id}">
          <div class="toolbar">
            <div class="plan-line">
              <span class="badge" data-field="badge">未加载</span>
              <span class="status-text" data-field="status"></span>
            </div>
            <div class="provider-actions">
              ${planSelect}
              ${unsupported ? '' : '<button type="button" data-action="credentials">API 设置</button>'}
            </div>
          </div>
          <form class="credentials hidden" data-field="credentialsForm" novalidate>
            <div class="credentials-title">接口凭证</div>
            ${credentialFields}
            <div class="credential-hint">${escapeHtml(provider.hint || '')}</div>
            <div class="credential-message" data-field="credentialMessage" aria-live="polite"></div>
            <div class="credential-actions">
              <button class="primary" type="submit">保存并刷新</button>
              <button type="button" data-action="cancelCredentials">取消</button>
            </div>
          </form>
          <div class="updated" data-field="updated"></div>
          <div class="warning hidden" data-field="warning"></div>
          <div class="message error hidden" data-field="errorBox">
            <div class="error-text" data-field="errorText"></div>
            <button type="button" data-action="credentials">配置 API</button>
          </div>
          <div class="cards" data-field="cards"></div>
          <div class="message empty hidden" data-field="empty">
            <div class="empty-title" data-field="emptyTitle"></div>
            <div class="empty-desc" data-field="emptyDesc"></div>
          </div>
        </div>
      </section>`;
    }).join('');
  }

  function renderCards(provider, data) {
    const container = field(provider, 'cards');
    if (!container) {
      return;
    }
    if (!data || !Array.isArray(data.windows) || data.windows.length === 0) {
      container.innerHTML = '';
      return;
    }
    container.innerHTML = data.windows.map((item) => {
      const hasPercent = Number.isFinite(Number(item.percent));
      const percent = hasPercent ? Number(item.percent) : 0;
      const width = Math.max(0, Math.min(100, percent));
      const level = percentClass(percent);
      const resetAt = Number(item.resetAt) || 0;
      const exactTime = resetAt
        ? new Date(resetAt).toLocaleString('zh-CN', { hour12: false })
        : '';
      const resetText = formatReset(resetAt);
      const usedText = item.usedText ? String(item.usedText) : '';

      if (!hasPercent) {
        return `<section class="card">
          <div class="card-title">
            <span>${escapeHtml(item.label)}</span>
            <span class="balance-value">${escapeHtml(usedText)}</span>
          </div>
          ${resetText ? `<div class="reset" data-reset="${resetAt}" title="${escapeHtml(exactTime)}">${escapeHtml(resetText)}</div>` : ''}
        </section>`;
      }

      return `<section class="card">
        <div class="card-title">
          <span>${escapeHtml(item.label)}</span>
          <strong class="percent ${level}">${percent.toFixed(1)}%</strong>
        </div>
        <div class="track"><div class="fill ${level}" style="width:${width.toFixed(2)}%"></div></div>
        ${usedText ? `<div class="used">${escapeHtml(usedText)}</div>` : ''}
        ${resetText ? `<div class="reset" data-reset="${resetAt}" title="${escapeHtml(exactTime)}">${escapeHtml(resetText)}</div>` : ''}
      </section>`;
    }).join('');
  }

  function renderProvider(provider) {
    const root = section(provider);
    if (!root) {
      return;
    }
    const current = state.byProvider[provider] || { data: null, error: '', loading: false };
    const data = current.data;
    const collapsed = state.collapsed[provider] === true;

    root.classList.toggle('collapsed', collapsed);
    root.querySelector('[data-action="toggle"]').setAttribute('aria-expanded', String(!collapsed));
    const form = field(provider, 'credentialsForm');
    if (form) {
      form.classList.toggle('hidden', form.dataset.open !== 'true');
    }

    const summary = field(provider, 'summary');
    const percentages = (data?.windows || [])
      .map((item) => Number(item.percent))
      .filter((value) => Number.isFinite(value));
    const summaryText = data?.summaryText || '';
    if (percentages.length > 0) {
      const maxPercent = Math.max(...percentages);
      summary.textContent = `最高 ${maxPercent.toFixed(1)}%`;
      summary.title = '';
      summary.className = `provider-summary ${percentClass(maxPercent)}`;
    } else if (summaryText) {
      summary.textContent = summaryText;
      summary.title = summaryText;
      summary.className = 'provider-summary balance';
    } else if (current.loading && !data) {
      summary.textContent = '查询中…';
      summary.title = '';
      summary.className = 'provider-summary';
    } else if (current.error) {
      summary.textContent = '查询失败';
      summary.title = current.error;
      summary.className = 'provider-summary danger';
    } else if (data?.windows?.length) {
      summary.textContent = '余额';
      summary.title = '';
      summary.className = 'provider-summary';
    } else {
      summary.textContent = '暂无数据';
      summary.title = '';
      summary.className = 'provider-summary';
    }

    const refreshButton = root.querySelector('.provider-refresh');
    refreshButton.disabled = current.loading;
    refreshButton.textContent = current.loading ? '刷新中' : '刷新';

    const planSelect = field(provider, 'planType');
    if (planSelect) {
      planSelect.value = state.planType;
    }
    field(provider, 'badge').textContent = data?.planBadge || '未加载';
    field(provider, 'status').textContent = data?.statusText || '';
    field(provider, 'updated').textContent = data?.updatedAt
      ? `更新于 ${new Date(data.updatedAt).toLocaleTimeString('zh-CN', { hour12: false })}`
      : '';

    const warning = field(provider, 'warning');
    warning.textContent = data?.warning || '';
    warning.classList.toggle('hidden', !data?.warning);

    field(provider, 'errorText').textContent = current.error || '';
    field(provider, 'errorBox').classList.toggle('hidden', !current.error);

    renderCards(provider, data);

    const empty = field(provider, 'empty');
    let showEmpty = false;
    let title = '';
    let desc = '';
    if (!data && current.loading) {
      showEmpty = true;
      title = '正在查询用量…';
    } else if (!data && !current.error) {
      showEmpty = true;
      title = '暂无数据';
      desc = '点击“刷新”重试。';
    } else if (data && (!data.windows || data.windows.length === 0)) {
      showEmpty = true;
      title = `${data.planTitle || '当前平台'}暂无可展示额度`;
      desc = data.statusText || '接口未返回额度窗口，请确认账号套餐状态。';
    }
    empty.classList.toggle('hidden', !showEmpty);
    field(provider, 'emptyTitle').textContent = title;
    field(provider, 'emptyDesc').textContent = desc;
  }

  function saveCollapsed() {
    vscode.setState({ collapsed: state.collapsed });
  }

  function toggleProvider(provider) {
    state.collapsed[provider] = state.collapsed[provider] !== true;
    saveCollapsed();
    renderProvider(provider);
    if (state.collapsed[provider] !== true) {
      vscode.postMessage({ type: 'select', provider });
    }
  }

  function setCredentialMessage(provider, text, level) {
    const message = field(provider, 'credentialMessage');
    if (!message) {
      return;
    }
    message.textContent = text;
    message.className = `credential-message ${level || ''}`;
  }

  function openCredentials(provider) {
    const form = field(provider, 'credentialsForm');
    if (!form) {
      return;
    }
    form.dataset.open = 'true';
    form.classList.remove('hidden');
    form.querySelector('input[data-credential]')?.focus();
  }

  function closeCredentials(provider) {
    const form = field(provider, 'credentialsForm');
    if (!form) {
      return;
    }
    form.dataset.open = 'false';
    form.classList.add('hidden');
    form.querySelectorAll('input[data-credential]').forEach((input) => {
      input.value = '';
    });
    setCredentialMessage(provider, '', '');
  }

  function applyVisibleProviders(providers) {
    state.visibleProviders = providers;
    renderShell();
    renderPicker();
    state.providers
      .filter((provider) => providers.includes(provider.id))
      .forEach((provider) => renderProvider(provider.id));
    vscode.postMessage({ type: 'setVisibleProviders', providers });
  }

  byId('togglePicker').addEventListener('click', () => {
    state.pickerOpen = !state.pickerOpen;
    renderPicker();
  });

  byId('picker').addEventListener('click', (event) => {
    const action = event.target.closest('[data-action]');
    if (!action) {
      return;
    }
    if (action.dataset.action === 'selectAll') {
      const supported = state.providers
        .filter((provider) => provider.kind !== 'unsupported')
        .map((provider) => provider.id);
      applyVisibleProviders(supported);
      return;
    }
    if (action.dataset.action === 'selectNone') {
      applyVisibleProviders([]);
    }
  });

  byId('picker').addEventListener('change', (event) => {
    const input = event.target.closest('input[data-provider-id]');
    if (!input) {
      return;
    }
    const providerId = input.dataset.providerId;
    const next = new Set(state.visibleProviders);
    if (input.checked) {
      next.add(providerId);
    } else {
      next.delete(providerId);
    }
    applyVisibleProviders(state.providers.map((provider) => provider.id).filter((id) => next.has(id)));
  });

  byId('providers').addEventListener('click', (event) => {
    const actionElement = event.target.closest('[data-action]');
    if (!actionElement) return;
    const root = actionElement.closest('[data-provider-section]');
    const provider = root?.dataset.providerSection;
    if (!provider) return;
    const action = actionElement.dataset.action;

    if (action === 'toggle') {
      toggleProvider(provider);
    } else if (action === 'refresh') {
      vscode.postMessage({ type: 'refresh', provider });
    } else if (action === 'credentials') {
      openCredentials(provider);
    } else if (action === 'cancelCredentials') {
      closeCredentials(provider);
    }
  });

  byId('providers').addEventListener('submit', (event) => {
    const form = event.target.closest('[data-field="credentialsForm"]');
    if (!form) return;
    event.preventDefault();
    const root = form.closest('[data-provider-section]');
    const provider = root?.dataset.providerSection;
    if (!provider) return;
    const values = {};
    form.querySelectorAll('input[data-credential]').forEach((input) => {
      values[input.dataset.credential] = input.value;
    });
    const submit = form.querySelector('button[type="submit"]');
    submit.disabled = true;
    submit.textContent = '保存中…';
    setCredentialMessage(provider, '正在安全保存…', '');
    vscode.postMessage({ type: 'saveCredentials', provider, values });
  });

  byId('providers').addEventListener('change', (event) => {
    const select = event.target.closest('[data-field="planType"]');
    if (!select) return;
    state.planType = select.value;
    vscode.postMessage({ type: 'planType', value: select.value });
  });

  byId('refreshAll').addEventListener('click', () => {
    vscode.postMessage({ type: 'refreshAll' });
  });

  window.addEventListener('message', (event) => {
    const message = event.data;
    if (message.type === 'config') {
      const first = !state.providers.length;
      state.planType = message.planType || 'auto';
      state.groups = message.groups || [];
      state.providers = message.providers || [];
      state.visibleProviders = message.visibleProviders || [];
      state.credentialStatus = message.credentialStatus || {};
      if (first) {
        renderShell();
      }
      renderPicker();
      state.providers
        .filter((provider) => state.visibleProviders.includes(provider.id))
        .forEach((provider) => {
          const select = field(provider.id, 'planType');
          if (select) {
            select.value = state.planType;
          }
          renderProvider(provider.id);
        });
      return;
    }
    if (message.type === 'credentialsSaved' && providerDef(message.provider)) {
      const provider = message.provider;
      const form = field(provider, 'credentialsForm');
      if (form) {
        const submit = form.querySelector('button[type="submit"]');
        submit.disabled = false;
        submit.textContent = '保存并刷新';
        if (message.ok) {
          form.querySelectorAll('input[data-credential]').forEach((input) => {
            input.value = '';
          });
          setCredentialMessage(provider, '已保存，正在重新查询…', 'ok');
        } else {
          setCredentialMessage(provider, message.error || '保存失败，请重试。', 'error');
        }
      }
      return;
    }
    if (message.type !== 'state' || !providerDef(message.provider)) return;
    state.byProvider[message.provider] = {
      data: message.data || null,
      error: message.error || '',
      loading: Boolean(message.loading),
    };
    if (isVisible(message.provider)) {
      renderProvider(message.provider);
    }
  });

  window.setInterval(() => {
    document.querySelectorAll('[data-reset]').forEach((node) => {
      const timestamp = Number(node.getAttribute('data-reset')) || 0;
      const text = formatReset(timestamp);
      if (text) {
        node.textContent = text;
      }
    });
  }, 30000);

  vscode.postMessage({ type: 'ready' });
})();
