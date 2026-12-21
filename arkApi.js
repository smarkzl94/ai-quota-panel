'use strict';

const crypto = require('crypto');

const ENDPOINT = 'https://ark.cn-beijing.volcengineapi.com';
const SERVICE = 'ark';
const REGION = 'cn-beijing';
const VERSION = '2024-01-01';

class ArkApiError extends Error {
  constructor(message) {
    super(message);
    this.name = 'ArkApiError';
  }
}

function sha256Hex(value) {
  return crypto.createHash('sha256').update(value, 'utf8').digest('hex');
}

function hmac(key, value) {
  return crypto.createHmac('sha256', key).update(value, 'utf8').digest();
}

function sign(accessKeyId, secretAccessKey, options, sessionToken) {
  const xDate = new Date().toISOString().replace(/[:-]|\.\d{3}/g, '');
  const dateStamp = xDate.slice(0, 8);
  const unsignable = new Set([
    'authorization', 'content-type', 'content-length', 'user-agent',
    'presigned-expires', 'expect',
  ]);

  const headers = {
    'x-date': xDate,
    'x-content-sha256': sha256Hex(options.body),
    ...options.headers,
  };
  if (sessionToken) {
    headers['x-security-token'] = sessionToken;
  }

  const signedHeaders = {};
  for (const [key, value] of Object.entries(headers)) {
    if (!unsignable.has(key)) {
      signedHeaders[key] = value;
    }
  }

  const headerNames = Object.keys(signedHeaders).sort();
  const signedHeaderNames = headerNames.join(';');
  const canonicalHeaders = headerNames
    .map((key) => `${key}:${String(signedHeaders[key]).trim()}`)
    .join('\n');

  const canonicalRequest = [
    options.method.toUpperCase(),
    options.path || '/',
    options.query || '',
    `${canonicalHeaders}\n`,
    signedHeaderNames,
    signedHeaders['x-content-sha256'],
  ].join('\n');

  const credentialScope = `${dateStamp}/${REGION}/${SERVICE}/request`;
  const stringToSign = [
    'HMAC-SHA256',
    xDate,
    credentialScope,
    sha256Hex(canonicalRequest),
  ].join('\n');

  const kDate = hmac(secretAccessKey, dateStamp);
  const kRegion = hmac(kDate, REGION);
  const kService = hmac(kRegion, SERVICE);
  const kSigning = hmac(kService, 'request');
  const signature = crypto
    .createHmac('sha256', kSigning)
    .update(stringToSign, 'utf8')
    .digest('hex');

  return {
    Authorization: `HMAC-SHA256 Credential=${accessKeyId}/${credentialScope}, SignedHeaders=${signedHeaderNames}, Signature=${signature}`,
    'X-Date': xDate,
    'X-Content-Sha256': signedHeaders['x-content-sha256'],
    ...(sessionToken ? { 'X-Security-Token': sessionToken } : {}),
  };
}

async function callApi(action, accessKey, secretKey, sessionToken) {
  const query = `Action=${action}&Version=${VERSION}`;
  const body = '{}';
  const url = new URL(ENDPOINT);
  const signed = sign(accessKey, secretKey, {
    method: 'POST',
    path: '/',
    query,
    body,
    headers: {
      'content-type': 'application/json',
      host: url.hostname,
    },
  }, sessionToken);

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 15000);
  let response;
  let text;
  try {
    response = await fetch(`${ENDPOINT}/?${query}`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Host: url.hostname,
        'X-Date': signed['X-Date'],
        'X-Content-Sha256': signed['X-Content-Sha256'],
        Authorization: signed.Authorization,
        ...(signed['X-Security-Token']
          ? { 'X-Security-Token': signed['X-Security-Token'] }
          : {}),
      },
      body,
      signal: controller.signal,
    });
    text = await response.text();
  } catch (error) {
    if (error.name === 'AbortError') {
      throw new ArkApiError('请求火山方舟接口超时（15 秒）');
    }
    throw new ArkApiError(`网络错误：${error.message}`);
  } finally {
    clearTimeout(timer);
  }

  let data;
  try {
    data = JSON.parse(text);
  } catch {
    throw new ArkApiError(`接口返回非 JSON（HTTP ${response.status}）：${text.slice(0, 160)}`);
  }

  const apiError = data?.ResponseMetadata?.Error;
  if (apiError) {
    throw new ArkApiError(`${apiError.Code || 'Error'}: ${apiError.Message || '接口返回错误'}`);
  }
  if (!response.ok) {
    throw new ArkApiError(`HTTP ${response.status}：${text.slice(0, 200)}`);
  }
  if (!data.Result) {
    throw new ArkApiError('返回数据缺少 Result 字段');
  }
  return data.Result;
}

function numberValue(value) {
  const number = Number(value);
  return Number.isFinite(number) ? number : 0;
}

// 统一转成毫秒时间戳；接口中 Coding Plan 使用秒，AFP 使用毫秒。
function resetTimeMs(value) {
  const timestamp = numberValue(value);
  if (timestamp <= 0) {
    return 0;
  }
  return timestamp > 1e12 ? timestamp : timestamp * 1000;
}

function buildWindow(label, used, quota, resetAt, extra = {}) {
  const usedValue = numberValue(used);
  const quotaValue = numberValue(quota);
  return {
    label,
    percent: quotaValue > 0 ? (usedValue / quotaValue) * 100 : 0,
    usedText: quotaValue > 0
      ? `${formatNumber(usedValue)} / ${formatNumber(quotaValue)} AFP`
      : '',
    resetAt: resetTimeMs(resetAt),
    ...extra,
  };
}

function formatNumber(value) {
  return new Intl.NumberFormat('zh-CN', { maximumFractionDigits: 2 }).format(value);
}

function normalizeAfp(result) {
  const definitions = [
    ['AFPFiveHour', '近 5 小时'],
    ['AFPWeekly', '近 1 周'],
    ['AFPMonthly', '近 1 月'],
  ];
  const windows = [];
  for (const [key, label] of definitions) {
    const item = result[key];
    if (!item || typeof item !== 'object') {
      continue;
    }
    windows.push(buildWindow(label, item.Used, item.Quota, item.ResetTime));
  }

  return {
    kind: 'plan',
    planTitle: 'Agent Plan',
    planBadge: result.PlanType ? `AFP · ${result.PlanType}` : 'AFP 额度',
    statusText: '',
    windows,
  };
}

function normalizeCoding(result) {
  const labels = {
    session: '会话额度',
    weekly: '周额度',
    monthly: '月额度',
  };
  const order = ['session', 'weekly', 'monthly'];
  const quotas = Array.isArray(result.QuotaUsage) ? result.QuotaUsage : [];
  const windows = quotas
    .map((item) => ({
      label: labels[item.Level] || item.Level || '额度',
      percent: numberValue(item.Percent),
      usedText: '',
      resetAt: resetTimeMs(item.ResetTimestamp),
      level: item.Level,
    }))
    .sort((a, b) => {
      const ai = order.indexOf(a.level);
      const bi = order.indexOf(b.level);
      return (ai === -1 ? 99 : ai) - (bi === -1 ? 99 : bi);
    });

  return {
    kind: 'plan',
    planTitle: 'Coding Plan',
    planBadge: 'Coding Plan',
    statusText: result.Status ? `接口状态：${result.Status}` : '',
    windows,
  };
}

async function fetchUsage(options) {
  const { accessKey, secretKey, sessionToken = '', planType = 'auto' } = options;
  const fetchAgent = async () => normalizeAfp(
    await callApi('GetAFPUsage', accessKey, secretKey, sessionToken),
  );
  const fetchCoding = async () => normalizeCoding(
    await callApi('GetCodingPlanUsage', accessKey, secretKey, sessionToken),
  );

  if (planType === 'agent') {
    return fetchAgent();
  }
  if (planType === 'coding') {
    return fetchCoding();
  }
  const [agentResult, codingResult] = await Promise.allSettled([fetchAgent(), fetchCoding()]);
  const agent = agentResult.status === 'fulfilled' ? agentResult.value : null;
  const coding = codingResult.status === 'fulfilled' ? codingResult.value : null;

  if (agent?.windows.length) {
    return agent;
  }
  if (coding?.windows.length) {
    return coding;
  }
  if (agent) {
    return agent;
  }
  if (coding && !/Reclaimed|Expired|Inactive/i.test(coding.statusText)) {
    return coding;
  }
  if (agentResult.status === 'rejected') {
    throw new ArkApiError(`Agent Plan 查询失败：${agentResult.reason.message}`);
  }
  if (coding) {
    return coding;
  }

  const agentError = agentResult.status === 'rejected' ? agentResult.reason.message : '';
  const codingError = codingResult.status === 'rejected' ? codingResult.reason.message : '';
  throw new ArkApiError(`Agent Plan：${agentError || '无数据'}；Coding Plan：${codingError || '无数据'}`);
}

module.exports = {
  ArkApiError,
  fetchUsage,
};
