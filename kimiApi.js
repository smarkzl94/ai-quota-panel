'use strict';

const fs = require('fs');
const os = require('os');
const path = require('path');

const DEFAULT_BASE_URL = 'https://api.kimi.com/coding/v1';
const OAUTH_CLIENT_ID = '17e5f671-d194-4dfb-9706-5516cb48c098';

function kimiHome(configuredHome) {
  return (configuredHome || process.env.KIMI_CODE_HOME || path.join(os.homedir(), '.kimi-code')).trim();
}

function readCredentials(home) {
  try {
    const credentials = JSON.parse(
      fs.readFileSync(path.join(home, 'credentials', 'kimi-code.json'), 'utf8'),
    );
    return credentials.access_token ? credentials : null;
  } catch {
    return null;
  }
}

function expiresAtMs(credentials) {
  if (typeof credentials.expires_at !== 'number') {
    return null;
  }
  return credentials.expires_at < 1e12
    ? credentials.expires_at * 1000
    : credentials.expires_at;
}

async function refreshAccessToken(home, credentials) {
  if (!credentials.refresh_token) {
    throw new Error('Kimi 登录凭证缺少 refresh_token，请在终端运行 kimi 并执行 /login。');
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 15000);
  let data;
  let response;
  try {
    response = await fetch('https://auth.kimi.com/api/oauth/token', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded',
        Accept: 'application/json',
      },
      body: new URLSearchParams({
        client_id: OAUTH_CLIENT_ID,
        grant_type: 'refresh_token',
        refresh_token: credentials.refresh_token,
      }).toString(),
      signal: controller.signal,
    });
    data = await response.json();
  } catch (error) {
    throw new Error(`刷新 Kimi 凭证失败：${error.name === 'AbortError' ? '请求超时' : error.message}`);
  } finally {
    clearTimeout(timer);
  }

  if (!response.ok || !data.access_token) {
    if (data.error === 'invalid_grant') {
      throw new Error('Kimi 登录态已失效，请在终端运行 kimi 并执行 /login 重新登录。');
    }
    throw new Error(`刷新 Kimi 凭证失败：${data.error || `HTTP ${response.status}`}`);
  }

  const expiresIn = Number(data.expires_in) || 3600;
  const updated = {
    ...credentials,
    access_token: data.access_token,
    refresh_token: data.refresh_token || credentials.refresh_token,
    expires_in: expiresIn,
    expires_at: Math.floor(Date.now() / 1000) + expiresIn,
  };
  const credentialPath = path.join(home, 'credentials', 'kimi-code.json');
  try {
    fs.copyFileSync(credentialPath, `${credentialPath}.bak`);
    fs.writeFileSync(credentialPath, JSON.stringify(updated, null, 2), 'utf8');
  } catch {
    // 新 token 本次仍可使用；写回失败只影响下次刷新。
  }
  return data.access_token;
}

async function accessToken(home) {
  const credentials = readCredentials(home);
  if (!credentials) {
    throw new Error('未找到 Kimi Code 登录凭证。请先在终端运行 kimi 并执行 /login。');
  }
  const expiresAt = expiresAtMs(credentials);
  if (expiresAt === null || expiresAt - Date.now() > 60000) {
    return credentials.access_token;
  }
  return refreshAccessToken(home, credentials);
}

function baseUrl(home) {
  try {
    const config = fs.readFileSync(path.join(home, 'config.toml'), 'utf8');
    const section = config.match(/\[providers\."managed:kimi-code"\]([\s\S]*?)(?:\n\[|$)/);
    const managed = section?.[1]?.match(/^\s*base_url\s*=\s*"([^"]+)"/m);
    if (managed?.[1]) {
      return managed[1].replace(/\/+$/, '');
    }
  } catch {
    // 使用官方默认地址。
  }
  return DEFAULT_BASE_URL;
}

function toNumber(value) {
  const number = Number(value);
  return Number.isFinite(number) ? number : null;
}

function resetTimeMs(value) {
  if (!value) {
    return 0;
  }
  if (typeof value === 'number') {
    return value < 1e12 ? value * 1000 : value;
  }
  const parsed = Date.parse(value);
  return Number.isFinite(parsed) ? parsed : 0;
}

function labelOf(item, detail, index) {
  const explicit = item.name || item.title || item.label
    || detail.name || detail.title || detail.label;
  if (explicit) {
    return String(explicit)
      .replace(/^(\d+)h limit$/i, '$1 小时额度')
      .replace(/^(\d+)d limit$/i, '$1 天额度')
      .replace(/week.*$/i, '每周额度')
      .replace(/month.*$/i, '每月额度');
  }
  const window = item.window || {};
  const duration = toNumber(window.duration ?? item.duration ?? detail.duration);
  const unit = String(window.timeUnit ?? item.timeUnit ?? detail.timeUnit ?? '');
  if (duration !== null) {
    if (unit.includes('MINUTE')) {
      return duration >= 60 && duration % 60 === 0 ? `${duration / 60} 小时额度` : `${duration} 分钟额度`;
    }
    if (unit.includes('HOUR')) return `${duration} 小时额度`;
    if (unit.includes('DAY')) {
      return duration >= 28 && duration <= 31 ? '每月额度' : `${duration} 天额度`;
    }
  }
  return `额度窗口 ${index + 1}`;
}

function rowFrom(raw, label) {
  if (!raw || typeof raw !== 'object') {
    return null;
  }
  const limit = toNumber(raw.limit);
  let used = toNumber(raw.used);
  if (used === null) {
    const remaining = toNumber(raw.remaining);
    if (remaining !== null && limit !== null) {
      used = limit - remaining;
    }
  }
  if (used === null && limit === null) {
    return null;
  }
  const usedValue = used ?? 0;
  const limitValue = limit ?? 0;
  return {
    label,
    percent: limitValue > 0 ? Math.max(0, Math.min(100, (usedValue / limitValue) * 100)) : 0,
    usedText: `${usedValue.toLocaleString('zh-CN')} / ${limitValue.toLocaleString('zh-CN')}`,
    resetAt: resetTimeMs(raw.reset_at || raw.resetAt || raw.reset_time || raw.resetTime),
  };
}

function parseCodingUsage(payload) {
  const windows = [];
  const summary = rowFrom(payload.usage, '每周额度');
  if (summary) {
    windows.push(summary);
  }
  if (Array.isArray(payload.limits)) {
    payload.limits.forEach((item, index) => {
      const detail = item.detail && typeof item.detail === 'object' ? item.detail : item;
      const row = rowFrom(detail, labelOf(item, detail, index));
      if (row) {
        windows.push(row);
      }
    });
  }
  if (payload.totalQuota && typeof payload.totalQuota === 'object') {
    const total = rowFrom(payload.totalQuota, '每月总量');
    if (total) {
      windows.push(total);
    }
  }
  return windows;
}

async function fetchCodingUsage(home) {
  const token = await accessToken(home);
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 15000);
  let response;
  let payload;
  try {
    response = await fetch(`${baseUrl(home)}/usages`, {
      headers: {
        Authorization: `Bearer ${token}`,
        Accept: 'application/json',
      },
      signal: controller.signal,
    });
    payload = await response.json();
  } catch (error) {
    throw new Error(`请求 Kimi 额度失败：${error.name === 'AbortError' ? '请求超时' : error.message}`);
  } finally {
    clearTimeout(timer);
  }

  if (!response.ok) {
    const hint = response.status === 401
      ? 'Kimi 凭证无效，请在终端运行 kimi 并执行 /login。'
      : `Kimi 接口返回 HTTP ${response.status}`;
    throw new Error(hint);
  }

  return {
    windows: parseCodingUsage(payload),
    parallel: toNumber(payload.parallel?.limit),
  };
}

async function fetchWebMonthly(token) {
  if (!token) {
    return { windows: [], warning: '' };
  }
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 15000);
  try {
    const response = await fetch(
      'https://www.kimi.com/apiv2/kimi.gateway.membership.v2.MembershipService/GetSubscriptionStats',
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json',
          'connect-protocol-version': '1',
        },
        body: '{}',
        signal: controller.signal,
      },
    );
    if (!response.ok) {
      return {
        windows: [],
        warning: response.status === 401
          ? 'kimi.com 网页统计 Token 已失效，当前仅显示 Coding 额度。'
          : `网页月度统计请求失败（HTTP ${response.status}）。`,
      };
    }
    const payload = await response.json();
    const windows = [];
    const monthly = payload.subscriptionBalance;
    const ratio = toNumber(monthly?.amountUsedRatio);
    if (ratio !== null) {
      windows.push({
        label: '每月订阅总量',
        percent: Math.max(0, Math.min(100, ratio * 100)),
        usedText: '',
        resetAt: resetTimeMs(monthly.expireTime),
      });
    }
    if (Array.isArray(payload.giftBalances)) {
      payload.giftBalances.forEach((gift, index) => {
        const giftRatio = toNumber(gift.amountUsedRatio);
        if (giftRatio !== null) {
          windows.push({
            label: payload.giftBalances.length > 1 ? `赠送额度 ${index + 1}` : '赠送额度',
            percent: Math.max(0, Math.min(100, giftRatio * 100)),
            usedText: '',
            resetAt: resetTimeMs(gift.expireTime),
          });
        }
      });
    }
    return { windows, warning: '' };
  } catch (error) {
    return {
      windows: [],
      warning: `网页月度统计请求失败：${error.name === 'AbortError' ? '超时' : error.message}`,
    };
  } finally {
    clearTimeout(timer);
  }
}

async function fetchUsage({ configuredHome = '', webToken = '' }) {
  const home = kimiHome(configuredHome);
  const coding = await fetchCodingUsage(home);
  const web = await fetchWebMonthly(webToken);
  return {
    kind: 'plan',
    planTitle: 'Kimi Code',
    planBadge: 'Kimi Code',
    statusText: coding.parallel !== null ? `并发上限 ${coding.parallel}` : '',
    warning: web.warning,
    windows: [...coding.windows, ...web.windows],
  };
}

module.exports = { fetchUsage };
