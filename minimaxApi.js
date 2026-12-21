'use strict';

const CN_ENDPOINT = 'https://www.minimaxi.com/v1/api/openplatform/coding_plan/remains';
const GLOBAL_ENDPOINT = 'https://www.minimax.io/v1/api/openplatform/coding_plan/remains';

function clampPercent(value) {
  return Math.max(0, Math.min(100, value));
}

function usedPercentFromRemaining(remaining) {
  return clampPercent(100 - Number(remaining));
}

function toResetAt(endTime, remainsTime) {
  const end = Number(endTime);
  if (Number.isFinite(end) && end > 0) {
    return end < 1e12 ? end * 1000 : end;
  }
  const remains = Number(remainsTime);
  return Number.isFinite(remains) && remains > 0 ? Date.now() + remains : 0;
}

function modelWindows(model, includeModelName) {
  const prefix = includeModelName && model.model_name ? `${model.model_name} · ` : '';
  const windows = [];

  const hasIntervalRemaining = model.current_interval_remaining_percent != null;
  const intervalTotal = Number(model.current_interval_total_count) || 0;
  const intervalUsed = Number(model.current_interval_usage_count) || 0;
  let intervalPercent = null;
  if (hasIntervalRemaining) {
    intervalPercent = usedPercentFromRemaining(model.current_interval_remaining_percent);
  } else if (intervalTotal > 0) {
    intervalPercent = clampPercent((intervalUsed / intervalTotal) * 100);
  }
  if (intervalPercent != null) {
    windows.push({
      label: `${prefix}5 小时`,
      percent: intervalPercent,
      usedText: intervalTotal > 0 ? `${intervalUsed} / ${intervalTotal} 次` : '',
      resetAt: toResetAt(model.end_time, model.remains_time),
    });
  }

  const hasWeeklyRemaining = model.current_weekly_remaining_percent != null;
  const weeklyTotal = Number(model.current_weekly_total_count) || 0;
  const weeklyUsed = Number(model.current_weekly_usage_count) || 0;
  let weeklyPercent = null;
  if (hasWeeklyRemaining) {
    weeklyPercent = usedPercentFromRemaining(model.current_weekly_remaining_percent);
  } else if (weeklyTotal > 0) {
    weeklyPercent = clampPercent((weeklyUsed / weeklyTotal) * 100);
  }
  if (weeklyPercent != null) {
    windows.push({
      label: `${prefix}本周`,
      percent: weeklyPercent,
      usedText: weeklyTotal > 0 ? `${weeklyUsed} / ${weeklyTotal} 次` : '',
      resetAt: toResetAt(model.weekly_end_time, model.weekly_remains_time),
    });
  }

  return windows;
}

async function requestUsage(token, endpoint, region) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 15000);
  let response;
  let data;
  try {
    response = await fetch(endpoint, {
      headers: {
        Authorization: `Bearer ${token}`,
        referer: 'https://platform.minimaxi.com/',
        Accept: 'application/json',
      },
      signal: controller.signal,
    });
    data = await response.json();
  } catch (error) {
    if (error.name === 'AbortError') {
      throw new Error('请求 MiniMax 接口超时（15 秒）');
    }
    throw new Error(`请求 MiniMax 失败：${error.message}`);
  } finally {
    clearTimeout(timer);
  }

  if (!response.ok) {
    throw new Error(`MiniMax 接口返回 HTTP ${response.status}`);
  }
  const statusCode = data?.base_resp?.status_code;
  if (statusCode != null && statusCode !== 0) {
    throw new Error(`MiniMax 接口错误 ${statusCode}：${data.base_resp.status_msg || '未知错误'}`);
  }

  const models = Array.isArray(data.model_remains) ? data.model_remains : [];
  const validModels = models.filter((model) => (
    model.current_interval_remaining_percent != null
    || model.current_weekly_remaining_percent != null
    || Number(model.current_interval_total_count) > 0
    || Number(model.current_weekly_total_count) > 0
  ));
  const windows = validModels.flatMap((model) => modelWindows(model, validModels.length > 1));
  const names = [...new Set(validModels.map((model) => model.model_name).filter(Boolean))];

  return {
    kind: 'plan',
    planTitle: 'MiniMax Coding Plan',
    planBadge: `MiniMax ${region}${names.length === 1 ? ` · ${names[0]}` : ''}`,
    statusText: '',
    windows,
  };
}

async function fetchUsage({ token = '', region = '国内' } = {}) {
  if (!token) {
    throw new Error('未配置 MiniMax Token。请点击“API 设置”填写 Coding Plan Token。');
  }
  return region === '国际'
    ? requestUsage(token, GLOBAL_ENDPOINT, '国际')
    : requestUsage(token, CN_ENDPOINT, '国内');
}

module.exports = { fetchUsage };
