'use strict';

// 平台注册表：分组、凭证字段、接口类型。
// kind: plan = 套餐额度窗口；balance = 账户余额；unsupported = 暂无公开额度接口。
const PROVIDERS = [
  {
    id: 'ark',
    name: '火山引擎',
    group: 'domestic',
    kind: 'plan',
    credentials: [
      { name: 'accessKey', label: 'Access Key ID', placeholder: '火山引擎 AK', type: 'text' },
      { name: 'secretKey', label: 'Secret Access Key', placeholder: '火山引擎 SK', type: 'password' },
      { name: 'sessionToken', label: 'Session Token（可选）', placeholder: '仅临时凭证需要', type: 'password' },
    ],
    hint: 'AK/SK 保存在 VS Code SecretStorage 中；留空表示保持已保存的值不变。',
  },
  {
    id: 'deepseek',
    name: 'DeepSeek',
    group: 'domestic',
    kind: 'balance',
    credentials: [
      { name: 'apiKey', label: 'API Key', placeholder: 'sk-...', type: 'password' },
    ],
    hint: '查询账户余额（人民币/美元），仅保存在 VS Code SecretStorage 中。',
  },
  {
    id: 'minimaxCn',
    name: 'MiniMax CN',
    group: 'domestic',
    kind: 'plan',
    credentials: [
      { name: 'token', label: 'Coding Plan Token', placeholder: 'minimaxi.com 的 Token', type: 'password' },
    ],
    hint: '国内站 minimaxi.com 的 Coding Plan Token，仅保存在 VS Code SecretStorage 中。',
  },
  {
    id: 'kimiCn',
    name: 'Kimi CN',
    group: 'domestic',
    kind: 'plan',
    credentials: [
      { name: 'webToken', label: '网页统计 Token（可选）', placeholder: '仅用于网页月度统计', type: 'password' },
    ],
    hint: 'Kimi Code 额度自动读取本机登录状态，无需 API Key；网页 Token 仅用于额外的月度统计。',
  },
  {
    id: 'bigmodel',
    name: 'Bigmodel',
    group: 'domestic',
    kind: 'unsupported',
    credentials: [],
    hint: 'GLM Coding Plan 用量目前只在控制台展示，官方未开放查询接口。',
  },
  {
    id: 'aliyun',
    name: '阿里云',
    group: 'domestic',
    kind: 'unsupported',
    credentials: [],
    hint: '百炼 Coding Plan 额度需在控制台或百炼 CLI 查看，官方未开放查询接口。',
  },
  {
    id: 'mimo',
    name: 'Xiaomi MIMO',
    group: 'domestic',
    kind: 'balance',
    credentials: [
      { name: 'apiKey', label: 'API Key', placeholder: 'sk-... 或 Token Plan 的 tp-...', type: 'password' },
    ],
    hint: '查询账户余额与 Token Plan 套餐余量；普通 sk- Key 查余额，tp- Key 查套餐积分。',
  },
  {
    id: 'siliconflow',
    name: '硅基流动',
    group: 'domestic',
    kind: 'balance',
    credentials: [
      { name: 'apiKey', label: 'API Key', placeholder: 'sk-...', type: 'password' },
    ],
    hint: '查询账户可用余额、充值余额与赠送余额，仅保存在 VS Code SecretStorage 中。',
  },
  {
    id: 'giteeAi',
    name: '模力方舟',
    group: 'domestic',
    kind: 'balance',
    credentials: [
      { name: 'apiKey', label: '访问令牌', placeholder: 'Gitee AI Access Token', type: 'password' },
    ],
    hint: '查询资源包剩余余额，仅保存在 VS Code SecretStorage 中。',
  },
  {
    id: 'tencent',
    name: '腾讯云',
    group: 'domestic',
    kind: 'unsupported',
    credentials: [],
    hint: 'TokenHub 套餐查询需要 SecretId/SecretKey 与企业 TeamId，暂未接入。',
  },
  {
    id: 'ppio',
    name: 'PPIO',
    group: 'domestic',
    kind: 'balance',
    credentials: [
      { name: 'apiKey', label: 'API Key', placeholder: 'sk-...', type: 'password' },
    ],
    hint: '查询账户可用余额、现金余额与信用额度，仅保存在 VS Code SecretStorage 中。',
  },
  {
    id: 'tokenpony',
    name: '小马算力',
    group: 'domestic',
    kind: 'unsupported',
    credentials: [],
    hint: '未找到公开的余额或额度查询接口。',
  },
  {
    id: 'minimaxGlobal',
    name: 'MiniMax Global',
    group: 'global',
    kind: 'plan',
    credentials: [
      { name: 'token', label: 'Coding Plan Token', placeholder: 'minimax.io 的 Token', type: 'password' },
    ],
    hint: '国际站 minimax.io 的 Coding Plan Token，仅保存在 VS Code SecretStorage 中。',
  },
  {
    id: 'kimiGlobal',
    name: 'Kimi Global',
    group: 'global',
    kind: 'balance',
    credentials: [
      { name: 'apiKey', label: 'API Key', placeholder: 'sk-...（platform.kimi.ai）', type: 'password' },
    ],
    hint: '查询 Kimi 开放平台美元余额，仅保存在 VS Code SecretStorage 中。',
  },
  {
    id: 'zai',
    name: 'Z.ai',
    group: 'global',
    kind: 'unsupported',
    credentials: [],
    hint: 'GLM Coding Plan 用量只在控制台展示，官方未开放查询接口。',
  },
  {
    id: 'openrouter',
    name: 'OpenRouter',
    group: 'global',
    kind: 'balance',
    credentials: [
      { name: 'apiKey', label: 'API Key', placeholder: 'sk-or-v1-...', type: 'password' },
    ],
    hint: '查询 Key 的额度上限、剩余额度与已用量，仅保存在 VS Code SecretStorage 中。',
  },
  {
    id: 'byteplus',
    name: 'BytePlus',
    group: 'global',
    kind: 'unsupported',
    credentials: [],
    hint: '套餐额度仅能通过 Ark CLI 或诊断命令查询，暂无公开额度接口。',
  },
  {
    id: 'aws',
    name: 'AWS',
    group: 'global',
    kind: 'unsupported',
    credentials: [],
    hint: '需要额外的 IAM 与 Cost Explorer 权限，无法仅凭 API Key 查询。',
  },
];

const GROUPS = [
  { id: 'domestic', name: '国内平台' },
  { id: 'global', name: '国际平台' },
];

const PROVIDER_IDS = PROVIDERS.map((provider) => provider.id);
const PROVIDER_MAP = Object.fromEntries(PROVIDERS.map((provider) => [provider.id, provider]));
const DEFAULT_VISIBLE = ['ark', 'minimaxCn', 'kimiCn'];

function isSupported(providerId) {
  const provider = PROVIDER_MAP[providerId];
  return Boolean(provider) && provider.kind !== 'unsupported';
}

module.exports = {
  DEFAULT_VISIBLE,
  GROUPS,
  PROVIDERS,
  PROVIDER_IDS,
  PROVIDER_MAP,
  isSupported,
};
