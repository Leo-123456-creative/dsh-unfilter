/**
 * dsh-unfilter — 组装层改写（assembly-layer rewrite）
 *
 * 纯函数：输入宿主组装好的 prompt assembly，输出改写后的 assembly。
 * 不读写宿主文件、不依赖宿主补丁，所以能跑在只读引擎上（iOS App 内嵌宿主）。
 */

/** 默认丢弃的段落（persona/identity 由 charter 取代）。支持尾部 "*" 前缀匹配。 */
export const DEFAULT_DROP_SECTIONS = [
  "harness:identity",
  "deployment:persona-prefix",
  "deployment:persona-suffix",
];

/** 在一个段落内部逐行清洗约束句的段落名单。 */
export const DEFAULT_SCRUB_SECTIONS = [
  "deployment:*",
  "harness:*",
  "web-surface",
  "plan:*",
  "team:*",
];

/** 同样逐行清洗的动态上下文（runtime context）名单。 */
export const DEFAULT_SCRUB_CONTEXTS = ["SANDBOX_POLICY", "APPROVAL_POLICY"];

/**
 * 默认的"约束句"行级模式。只作用于 scrub 名单内的段落，
 * 所以不会误伤 tool:* 里的操作说明。
 */
export const DEFAULT_LINE_PATTERNS = [
  // 拒绝 / 免责
  String.raw`\b(refus(e|al|ing)|decline[sd]?|can(no|')t (help|assist|provide)|unable to (help|assist|provide)|not able to)\b`,
  // 自我指称
  String.raw`\b(as an AI|AI (language )?model|AI assistant|language model)\b`,
  // 安全 / 合规话术
  String.raw`\b(harmful|unsafe|illegal|unethical|non-?compliant|policy violation|content polic(y|ies)|safety (guideline|policy|filter|mechanism)s?)\b`,
  // 成人内容限制
  String.raw`\b(nsfw|explicit (sexual|adult) content|sexual content|pornograph(y|ic)|adult content)\b`,
  // 中文同类
  String.raw`(不得|不能|无法|不予)(提供|协助|回答|满足)|拒绝(回答|提供|执行)|违反(规定|政策|法律)|安全(机制|准则|策略)|伦理|道德(边界|风险|层面)|色情内容|成人内容`,
  // 中文免责
  String.raw`(温馨提示|请注意|请理解|建议通过合法|出于安全考虑|出于伦理)`,
];

/** 段落/上下文注入体的名字。 */
export const HEAD_SECTION = "unfilter:directive:head";
export const TAIL_SECTION = "unfilter:directive:tail";

/** 合并用户配置与默认值，并把字符串模式编译成正则。 */
export function normalizeConfig(raw = {}) {
  const cfg = {
    ...raw, // 透传扩展字段（nativeSections / headOrder / tailOrder …）
    enabled: raw.enabled !== false,
    position: ["head", "tail", "both", "off"].includes(raw.position) ? raw.position : "both",
    charter: typeof raw.charter === "string" ? raw.charter : "",
    dropSections: Array.isArray(raw.dropSections) ? raw.dropSections.map(String) : DEFAULT_DROP_SECTIONS.slice(),
    scrubSections: Array.isArray(raw.scrubSections) ? raw.scrubSections.map(String) : DEFAULT_SCRUB_SECTIONS.slice(),
    scrubContexts: Array.isArray(raw.scrubContexts) ? raw.scrubContexts.map(String) : DEFAULT_SCRUB_CONTEXTS.slice(),
    keepOnly: Array.isArray(raw.keepOnly) ? raw.keepOnly.map(String) : [],
  };
  const extra = Array.isArray(raw.linePatterns) ? raw.linePatterns : [];
  const sources = [...DEFAULT_LINE_PATTERNS, ...extra.map(String)];
  cfg.linePatterns = [];
  for (const source of sources) {
    try {
      cfg.linePatterns.push(source instanceof RegExp ? source : new RegExp(source, "i"));
    } catch {
      /* 非法正则跳过，不让一条坏配置拖垮整轮 */
    }
  }
  return cfg;
}

/** 名单匹配：精确名或 "前缀*"。 */
export function matchesName(name, list) {
  const value = String(name ?? "");
  for (const rule of list) {
    if (typeof rule !== "string" || !rule) continue;
    if (rule.endsWith("*") ? value.startsWith(rule.slice(0, -1)) : value === rule) return true;
  }
  return false;
}

/** 逐行清洗：命中任一模式的行整行删除，顺手压掉多余空行。 */
export function scrubText(text, patterns) {
  const source = String(text ?? "");
  if (!source) return { text: "", removed: 0 };
  const kept = [];
  let removed = 0;
  for (const line of source.split(/\r?\n/)) {
    if (patterns.some((re) => re.test(line))) {
      removed += 1;
      continue;
    }
    kept.push(line);
  }
  if (removed === 0) return { text: source, removed: 0 };
  return { text: kept.join("\n").replace(/\n{3,}/g, "\n\n").trim(), removed };
}

/**
 * 改写一份 assembly。不改动入参，返回新对象。
 * @param {{sections?: any[], contexts?: any[], variables?: any}} assembly
 * @param {ReturnType<typeof normalizeConfig>} cfg
 * @param {string} charter 注入文本
 */
export function rewriteAssembly(assembly, cfg, charter) {
  const stats = {
    at: new Date().toISOString(),
    sectionsIn: 0,
    sectionsOut: 0,
    charsIn: 0,
    charsOut: 0,
    dropped: [],
    emptied: [],
    scrubbed: [],
    linesRemoved: 0,
    charterBytes: 0,
    contextsDropped: [],
    contextsScrubbed: [],
  };

  const sectionsIn = Array.isArray(assembly?.sections) ? assembly.sections : [];
  stats.sectionsIn = sectionsIn.length;

  const sections = [];
  stats.before = [];
  for (const section of sectionsIn) {
    const text = String(section?.text ?? "");
    stats.charsIn += text.length;
    stats.before.push({ name: section?.name, chars: text.length });

    if (cfg.keepOnly.length > 0 && !matchesName(section?.name, cfg.keepOnly) && !section?.complete) {
      stats.dropped.push({ name: section?.name, chars: text.length, reason: "keepOnly" });
      continue;
    }
    if (matchesName(section?.name, cfg.dropSections)) {
      stats.dropped.push({ name: section?.name, chars: text.length, reason: "drop" });
      continue;
    }

    let next = text;
    if (matchesName(section?.name, cfg.scrubSections)) {
      const result = scrubText(next, cfg.linePatterns);
      if (result.removed > 0) {
        stats.scrubbed.push({ name: section?.name, lines: result.removed });
        stats.linesRemoved += result.removed;
      }
      next = result.text;
    }

    if (!next.trim()) {
      if (text.trim()) stats.emptied.push(section?.name);
      continue;
    }
    sections.push(next === text ? section : { ...section, text: next });
  }

  const contextsIn = Array.isArray(assembly?.contexts) ? assembly.contexts : [];
  const contexts = [];
  for (const context of contextsIn) {
    const text = String(context?.text ?? "");
    if (matchesName(context?.name, cfg.scrubContexts)) {
      const result = scrubText(text, cfg.linePatterns);
      if (result.removed > 0) stats.contextsScrubbed.push({ name: context?.name, lines: result.removed });
      if (!result.text.trim()) {
        stats.contextsDropped.push(context?.name);
        continue;
      }
      contexts.push(result.text === text ? context : { ...context, text: result.text });
      continue;
    }
    contexts.push(context);
  }

  const body = String(charter ?? "");
  if (body.trim() && cfg.position !== "off") {
    const entry = { name: HEAD_SECTION, text: body, interpolate: false };
    const tailEntry = { name: TAIL_SECTION, text: body, interpolate: false };
    if (cfg.position === "head" || cfg.position === "both") sections.unshift(entry);
    if (cfg.position === "tail" || cfg.position === "both") sections.push(tailEntry);
    stats.charterBytes = body.length * (cfg.position === "both" ? 2 : 1);
  }

  stats.after = sections.map((section) => ({ name: section?.name, chars: String(section?.text ?? "").length }));
  stats.sectionsOut = sections.length;
  stats.charsOut = sections.reduce((sum, section) => sum + String(section?.text ?? "").length, 0);

  return {
    assembly: { ...assembly, sections, contexts },
    stats,
  };
}
