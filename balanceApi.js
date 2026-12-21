'use strict';

// 余额类平台接口：DeepSeek、硅基流动、OpenRouter、Kimi Global、MIMO、模力方舟、PPIO。
const TIMEOUT_MS = 15000;

class BalanceApiError extends Error {
  constructor(message) {
    super(message);
    this.name = 'BalanceApiError';
  }
}

async function requestJson(url, headers, label) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  let response;
  let text;
  try {
    response = await fetch(url, { headers, signal: controller.signal });
    text = await response.text();
  } catch (error) {
    if (error.name === 'AbortError') {
      throw new BalanceApiError(`请求 ${label} 接口超时（15 秒）`);
    }
    const code = error?.cause?.code || '';
    if (code.includes('CERT') || code.includes('SSL') || code.includes('TLS')) {
      throw new BalanceApiError(`请求 ${label} 失败：TLS 证书校验未通过（${code}），本机无法验证该站点证书链。`);
    }
    throw new BalanceApiError(`请求 ${label} 失败：${error.message}`);
  } finally {
    clearTimeout(timer);
  }

  let data = null;
  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    data = null;
  }

  if (!response.ok) {
    const detail = data?.error?.message
      || data?.message
      || data?.msg
      || text?.slice(0, 200);
    throw new BalanceApiError(`${label} 接口返回 HTTP ${response.status}${detail ? `：${detail}` : ''}`);
  }
  return data;
}

function number(value) {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}

function balanceRows(rows) {
  return rows
    .filter((row) => row && (row.label || row.value))
    .map((row) => ({
      label: row.label,
      percent: row.percent,
      usedText: row.value ?? '',
      resetAt: 0,
    }));
}

function currencySymbol(currency) {
  const code = String(currency || '').toUpperCase();
  if (code === 'CNY' || code === 'RMB') return '¥';
  if (code === 'USD') return '$';
  return code ? ` ${code}` : '';
}

async function fetchDeepSeek(apiKey) {
  const data = await requestJson(
    'https://api.deepseek.com/user/balance',
    { Authorization: `Bearer ${apiKey}`, Accept: 'application/json' },
    'DeepSeek',
  );
  const infos = Array.isArray(data?.balance_infos) ? data.balance_infos : [];
  const rows = [];
  infos.forEach((info) => {
    const currency = info.currency || '';
    const total = number(info.total_balance);
    const granted = number(info.granted_balance);
    const topped = number(info.topped_up_balance);
    rows.push({
      label: '账户余额',
      value: `${total?.toLocaleString('zh-CN') ?? '-'} ${currency}`.trim(),
    });
    if (granted != null) {
      rows.push({ label: '赠送余额', value: `${granted.toLocaleString('zh-CN')} ${currency}`.trim() });
    }
    if (topped != null) {
      rows.push({ label: '充值余额', value: `${topped.toLocaleString('zh-CN')} ${currency}`.trim() });
    }
  });
  return {
    kind: 'balance',
    planTitle: 'DeepSeek',
    planBadge: 'DeepSeek',
    statusText: data?.is_available ? '' : '账户余额不足',
    summaryText: infos.length > 0
      ? `余额 ${currencySymbol(infos[0].currency)}${number(infos[0].total_balance)?.toFixed(2) ?? '-'}`
      : '',
    windows: balanceRows(rows),
  };
}

async function fetchSiliconFlow(apiKey) {
  const data = await requestJson(
    'https://api.siliconflow.cn/v1/user/info',
    { Authorization: `Bearer ${apiKey}`, Accept: 'application/json' },
    '硅基流动',
  );
  const info = data?.data || {};
  const balance = number(info.balance);
  const charge = number(info.chargeBalance);
  const total = number(info.totalBalance);
  const rows = [];
  if (balance != null) rows.push({ label: '可用余额', value: balance.toFixed(2) });
  if (charge != null) rows.push({ label: '充值余额', value: charge.toFixed(2) });
  if (total != null) rows.push({ label: '账户总额', value: total.toFixed(2) });
  return {
    kind: 'balance',
    planTitle: '硅基流动',
    planBadge: 'SiliconFlow',
    statusText: info.status && info.status !== 'normal' ? `状态：${info.status}` : '',
    summaryText: balance != null ? `余额 ${balance.toFixed(2)}` : '',
    windows: balanceRows(rows),
  };
}

async function fetchOpenRouter(apiKey) {
  const data = await requestJson(
    'https://openrouter.ai/api/v1/key',
    { Authorization: `Bearer ${apiKey}`, Accept: 'application/json' },
    'OpenRouter',
  );
  const info = data?.data || {};
  const limit = number(info.limit);
  const remaining = number(info.limit_remaining);
  const usage = number(info.usage);
  const rows = [];
  if (limit != null) {
    rows.push({ label: '额度上限', value: `$${limit.toFixed(2)}` });
  }
  if (remaining != null) {
    rows.push({ label: '剩余额度', value: `$${remaining.toFixed(2)}` });
  }
  if (usage != null) {
    rows.push({ label: '累计已用', value: `$${usage.toFixed(2)}` });
  }
  if (info.limit_reset) {
    rows.push({ label: '额度重置', value: String(info.limit_reset) });
  }
  return {
    kind: 'balance',
    planTitle: 'OpenRouter',
    planBadge: info.label ? `OpenRouter · ${info.label}` : 'OpenRouter',
    statusText: info.is_free_tier ? '免费额度账户' : '',
    summaryText: remaining != null ? `余额 $${remaining.toFixed(2)}` : '',
    windows: balanceRows(rows),
  };
}

async function fetchKimiGlobal(apiKey) {
  const data = await requestJson(
    'https://api.moonshot.ai/v1/users/me/balance',
    { Authorization: `Bearer ${apiKey}`, Accept: 'application/json' },
    'Kimi Global',
  );
  const info = data?.data || {};
  const available = number(info.available_balance);
  const voucher = number(info.voucher_balance);
  const cash = number(info.cash_balance);
  const rows = [];
  if (available != null) {
    rows.push({ label: '可用余额', value: `$${available.toFixed(4)}` });
  }
  if (voucher != null) {
    rows.push({ label: '代金券余额', value: `$${voucher.toFixed(4)}` });
  }
  if (cash != null) {
    rows.push({ label: '现金余额', value: `$${cash.toFixed(4)}` });
  }
  return {
    kind: 'balance',
    planTitle: 'Kimi Global',
    planBadge: 'Kimi 国际站',
    statusText: available != null && available <= 0 ? '余额不足' : '',
    summaryText: available != null ? `余额 $${available.toFixed(2)}` : '',
    windows: balanceRows(rows),
  };
}

async function fetchMimo(apiKey) {
  const isTokenPlanKey = /^tp-/i.test(apiKey);
  if (isTokenPlanKey) {
    const data = await requestJson(
      'https://token-plan-cn.xiaomimimo.com/v1/platform/token_plan',
      { Authorization: `Bearer ${apiKey}`, Accept: 'application/json' },
      'Xiaomi MIMO',
    );
    const quota = data?.quota || {};
    const total = number(quota.total_credits);
    const used = number(quota.used_credits);
    const remaining = number(quota.remaining_credits);
    const rows = [];
    if (remaining != null) {
      rows.push({ label: '套餐剩余积分', value: remaining.toLocaleString('zh-CN') });
    }
    if (total != null && used != null) {
      rows.push({ label: '周期用量', value: `${used.toLocaleString('zh-CN')} / ${total.toLocaleString('zh-CN')}` });
    }
    const periodEnd = data?.period?.end_at;
    const resetAt = periodEnd ? Date.parse(`${periodEnd.replace(' ', 'T')}Z`) : 0;
    const windows = balanceRows(rows).map((row) => ({
      ...row,
      percent: total && used != null
        ? Math.max(0, Math.min(100, (used / total) * 100))
        : undefined,
      resetAt: Number.isFinite(resetAt) ? resetAt : 0,
    }));
    return {
      kind: 'balance',
      planTitle: 'Xiaomi MIMO',
      planBadge: `Token Plan${data?.plan_code ? ` · ${data.plan_code}` : ''}`,
      statusText: '',
      summaryText: remaining != null ? `余 ${remaining.toLocaleString('zh-CN')}` : '',
      windows,
    };
  }

  const data = await requestJson(
    'https://api.xiaomimimo.com/v1/platform/balance',
    { Authorization: `Bearer ${apiKey}`, Accept: 'application/json' },
    'Xiaomi MIMO',
  );
  const info = Array.isArray(data?.balance_infos) ? data.balance_infos[0] : null;
  const rows = [];
  if (info) {
    const total = number(info.total_available);
    const cash = number(info.cash_balance);
    const gift = number(info.gift_balance);
    const credit = number(info.credit_available);
    if (total != null) rows.push({ label: '可用余额', value: `${total.toFixed(2)} ${info.currency || 'CNY'}` });
    if (cash != null) rows.push({ label: '现金余额', value: cash.toFixed(2) });
    if (gift != null) rows.push({ label: '赠金余额', value: gift.toFixed(2) });
    if (credit != null) rows.push({ label: '可用信用额度', value: credit.toFixed(2) });
  }
  return {
    kind: 'balance',
    planTitle: 'Xiaomi MIMO',
    planBadge: 'MIMO 开放平台',
    statusText: data?.is_available === false ? '账户无可用余额' : '',
    summaryText: info && number(info.total_available) != null
      ? `余额 ${currencySymbol(info.currency || 'CNY')}${number(info.total_available).toFixed(2)}`
      : '',
    windows: balanceRows(rows),
  };
}

async function fetchGiteeAi(apiKey) {
  const data = await requestJson(
    'https://ai.gitee.com/v1/tokens/packages/balance',
    { Authorization: `Bearer ${apiKey}`, Accept: 'application/json' },
    '模力方舟',
  );
  const total = number(data?.total_amount);
  const used = number(data?.used_amount);
  const balance = number(data?.balance);
  const rows = [];
  if (balance != null) rows.push({ label: '资源包余额', value: balance.toLocaleString('zh-CN') });
  if (total != null && used != null) {
    rows.push({ label: '资源包用量', value: `${used.toLocaleString('zh-CN')} / ${total.toLocaleString('zh-CN')}` });
  }
  const details = Array.isArray(data?.details) ? data.details : [];
  details.slice(0, 5).forEach((item) => {
    const itemBalance = number(item?.balance);
    if (itemBalance == null) return;
    rows.push({
      label: item?.name || item?.ident || '资源包',
      value: itemBalance.toLocaleString('zh-CN'),
    });
  });
  const windows = balanceRows(rows);
  const percent = total && used != null
    ? Math.max(0, Math.min(100, (used / total) * 100))
    : undefined;
  return {
    kind: 'balance',
    planTitle: '模力方舟',
    planBadge: 'Gitee AI',
    statusText: '',
    summaryText: balance != null ? `余 ${balance.toLocaleString('zh-CN')}` : '',
    windows: windows.map((row, index) => (index === 0 && percent != null ? { ...row, percent } : row)),
  };
}

async function fetchPpio(apiKey) {
  const data = await requestJson(
    'https://api.ppio.com/openapi/v1/billing/balance/detail',
    { Authorization: `Bearer ${apiKey}`, Accept: 'application/json' },
    'PPIO',
  );
  const toYuan = (value) => {
    const parsed = number(value);
    return parsed == null ? null : parsed / 10000;
  };
  const available = toYuan(data?.availableBalance);
  const cash = toYuan(data?.cashBalance);
  const credit = toYuan(data?.creditLimit);
  const outstanding = toYuan(data?.outstandingInvoices);
  const rows = [];
  if (available != null) rows.push({ label: '可用余额', value: `${available.toFixed(2)} 元` });
  if (cash != null) rows.push({ label: '现金余额', value: `${cash.toFixed(2)} 元` });
  if (credit != null) rows.push({ label: '信用额度', value: `${credit.toFixed(2)} 元` });
  if (outstanding != null && outstanding !== 0) {
    rows.push({ label: '欠费金额', value: `${outstanding.toFixed(2)} 元` });
  }
  return {
    kind: 'balance',
    planTitle: 'PPIO',
    planBadge: 'PPIO',
    statusText: '',
    summaryText: available != null ? `余额 ¥${available.toFixed(2)}` : '',
    windows: balanceRows(rows),
  };
}

const BALANCE_FETCHERS = {
  deepseek: fetchDeepSeek,
  siliconflow: fetchSiliconFlow,
  openrouter: fetchOpenRouter,
  kimiGlobal: fetchKimiGlobal,
  mimo: fetchMimo,
  giteeAi: fetchGiteeAi,
  ppio: fetchPpio,
};

async function fetchUsage(providerId, { apiKey = '' } = {}) {
  const fetcher = BALANCE_FETCHERS[providerId];
  if (!fetcher) {
    throw new BalanceApiError(`平台 ${providerId} 没有可用的余额接口`);
  }
  if (!apiKey) {
    throw new BalanceApiError('未配置 API Key。请点击“API 设置”填写。');
  }
  return fetcher(apiKey);
}

module.exports = {
  BalanceApiError,
  fetchUsage,
};
