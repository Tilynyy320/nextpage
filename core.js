/* NextPage / 续页 — local, dependency-free conversation handoff helpers. */
(function (root, factory) {
  'use strict';
  var api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.NextPageCore = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  var VERSION = '0.1.0';
  var CATEGORIES = { decision: '当前决定', todo: '未完成事项', context: '背景说明' };
  var own = function (object, key) { return Object.prototype.hasOwnProperty.call(object, key); };
  var isObject = function (value) { return value !== null && typeof value === 'object' && !Array.isArray(value); };
  var fail = function (message) { throw new Error(message); };
  var refKey = function (conversationId, messageId) { return JSON.stringify([conversationId, messageId]); };

  function safeString(value, fallback) {
    return typeof value === 'string' && value.length ? value : fallback;
  }

  function timestamp(value, warnings) {
    if (value === undefined || value === null || value === '') return null;
    var numeric = typeof value === 'number' || (typeof value === 'string' && /^-?\d+(\.\d+)?$/.test(value));
    var milliseconds = numeric ? Number(value) * 1000 : Date.parse(value);
    if (!Number.isFinite(milliseconds) || Math.abs(milliseconds) > 8640000000000000) {
      warnings.push('无法识别消息时间；没有推测或补写时间。');
      return null;
    }
    return new Date(milliseconds).toISOString();
  }

  function stringifyUnknown(value, warnings) {
    warnings.push('存在未支持的内容类型；其 JSON 已作为可读文本保留，请核对。');
    try { return JSON.stringify(value, null, 2); }
    catch (_) { fail('内容不是有效的 JSON，无法保留原始结构。'); }
  }

  function readContent(message) {
    var warnings = [];
    var attachments = [];
    var parts = [];
    var attachmentKeys = new Set();

    function attachment(value) {
      var item = {
        type: safeString(value.content_type, safeString(value.mime_type, 'attachment')),
        name: safeString(value.name, safeString(value.filename, safeString(value.title, '未命名附件'))),
        reference: safeString(value.asset_pointer, safeString(value.file_id, safeString(value.id, safeString(value.url, '')))),
        availability: 'unresolved'
      };
      var key = JSON.stringify([item.type, item.name, item.reference]);
      if (!attachmentKeys.has(key)) { attachmentKeys.add(key); attachments.push(item); }
    }

    function part(value) {
      if (typeof value === 'string') { parts.push(value); return; }
      if (!isObject(value)) { parts.push(stringifyUnknown(value, warnings)); return; }
      var kind = safeString(value.content_type, '');
      var isAsset = own(value, 'asset_pointer') || own(value, 'file_id') || /(?:image|audio|video|file)_asset_pointer/.test(kind);
      if (isAsset) attachment(value);
      if (typeof value.text === 'string') parts.push(value.text);
      else if (Array.isArray(value.parts)) value.parts.forEach(part);
      else if (!isAsset) parts.push(stringifyUnknown(value, warnings));
    }

    var content = message.content;
    if (typeof content === 'string') parts.push(content);
    else if (isObject(content)) {
      if (Array.isArray(content.parts)) content.parts.forEach(part);
      else if (typeof content.text === 'string') parts.push(content.text);
      else part(content);
    } else if (content === null || content === undefined) warnings.push('消息没有 content 字段；保留消息及其元数据。');
    else parts.push(stringifyUnknown(content, warnings));

    if (isObject(message.metadata) && Array.isArray(message.metadata.attachments)) {
      message.metadata.attachments.forEach(function (value) {
        if (isObject(value)) attachment(value);
        else warnings.push('附件元数据结构不受支持；未尝试读取或下载。');
      });
    }
    if (attachments.length) warnings.push('附件仅保留引用，未读取或下载；不能视为已备份附件内容。');
    return { text: parts.join('\n'), attachments: attachments, warnings: warnings };
  }

  function validateParents(nodes, conversationId, warnings) {
    var state = new Map();
    nodes.forEach(function (node, id) {
      if (node.parent !== null && node.parent !== undefined && typeof node.parent !== 'string') {
        fail('会话 ' + conversationId + ' 的节点 ' + id + ' 有无效 parent。');
      }
      if (typeof node.parent === 'string' && !nodes.has(node.parent)) {
        warnings.push('节点 ' + id + ' 的父节点 ' + node.parent + ' 未在本次导出中出现。');
      }
    });
    nodes.forEach(function (_, start) {
      if (state.get(start) === 2) return;
      var trail = [];
      var current = start;
      while (current && nodes.has(current) && state.get(current) !== 2) {
        if (state.get(current) === 1) fail('会话 ' + conversationId + ' 的分支存在循环，无法可靠解析。');
        state.set(current, 1);
        trail.push(current);
        current = nodes.get(current).parent;
      }
      trail.forEach(function (id) { state.set(id, 2); });
    });
  }

  function normalizeExport(raw, sourceName) {
    sourceName = safeString(sourceName, 'conversations.json');
    var input;
    if (Array.isArray(raw)) input = raw;
    else if (isObject(raw) && Array.isArray(raw.conversations)) input = raw.conversations;
    else if (isObject(raw) && isObject(raw.mapping)) input = [raw];
    else fail('不支持的导出结构。请选择包含 ChatGPT mapping 节点的会话 JSON。');

    var archive = { format: 'nextpage.archive.v1', sourceName: sourceName, conversations: [], warnings: [] };
    var conversationIds = new Set();
    input.forEach(function (source, index) {
      if (!isObject(source) || !isObject(source.mapping)) fail('第 ' + (index + 1) + ' 个会话缺少有效 mapping；没有跳过该会话。');
      var warnings = [];
      var id = safeString(source.id, safeString(source.conversation_id, 'conversation-' + (index + 1)));
      if (!source.id && !source.conversation_id) warnings.push('会话缺少 ID；使用文件内位置生成 ID，跨导出核对需人工确认。');
      if (conversationIds.has(id)) fail('会话 ID 重复：' + id + '。请分别导入不同快照，避免混淆来源。');
      conversationIds.add(id);
      var nodes = new Map();
      Object.keys(source.mapping).forEach(function (key) {
        if (!key) fail('会话 ' + id + ' 存在空节点 ID，无法可靠引用。');
        var node = source.mapping[key];
        if (!isObject(node)) fail('会话 ' + id + ' 的节点 ' + key + ' 结构无效。');
        nodes.set(key, node);
      });
      validateParents(nodes, id, warnings);

      var currentNodeId = typeof source.current_node === 'string' && nodes.has(source.current_node) ? source.current_node : null;
      var active = new Set();
      if (currentNodeId) {
        var walk = currentNodeId;
        while (walk && nodes.has(walk)) { active.add(walk); walk = nodes.get(walk).parent; }
      } else warnings.push('缺少有效 current_node，无法确认当前分支；全部消息仍然保留。');

      var seenSourceIds = new Set();
      var messages = [];
      nodes.forEach(function (node, nodeId) {
        if (node.message === null || node.message === undefined) return;
        if (!isObject(node.message)) fail('节点 ' + nodeId + ' 的 message 结构无效。');
        var sourceMessage = node.message;
        var body = readContent(sourceMessage);
        var sourceMessageId = safeString(sourceMessage.id, null);
        if (sourceMessageId && seenSourceIds.has(sourceMessageId)) body.warnings.push('原始消息 ID 重复；使用 mapping 节点 ID 区分。');
        if (sourceMessageId) seenSourceIds.add(sourceMessageId);
        if (sourceMessageId && sourceMessageId !== nodeId) body.warnings.push('原始消息 ID 与节点 ID 不同；两者均已保留。');
        var role = isObject(sourceMessage.author) ? safeString(sourceMessage.author.role, 'unknown') : 'unknown';
        if (role === 'unknown') body.warnings.push('缺少说话人角色；未推断说话人。');
        messages.push({
          id: nodeId,
          sourceMessageId: sourceMessageId,
          role: role,
          text: body.text,
          createdAt: timestamp(sourceMessage.create_time, body.warnings),
          parentId: typeof node.parent === 'string' ? node.parent : null,
          onCurrentBranch: active.has(nodeId),
          attachments: body.attachments,
          warnings: body.warnings
        });
      });
      archive.conversations.push({
        id: id,
        title: safeString(source.title, '未命名会话'),
        currentNodeId: currentNodeId,
        messages: messages,
        warnings: warnings
      });
      if (warnings.length) archive.warnings.push(id + '：' + warnings.join(' '));
    });
    if (!input.length) archive.warnings.push('此文件没有会话。');
    return archive;
  }

  async function sha256(text) {
    if (typeof text !== 'string') fail('校验内容必须是字符串。');
    var cryptoAPI = typeof globalThis !== 'undefined' ? globalThis.crypto : null;
    if (!cryptoAPI || !cryptoAPI.subtle) {
      if (typeof require === 'function') cryptoAPI = require('node:crypto').webcrypto;
    }
    if (!cryptoAPI || !cryptoAPI.subtle) fail('此浏览器没有可用的 SHA-256 功能。请使用近期版本的浏览器；未生成替代校验值。');
    var bytes = new TextEncoder().encode(text);
    var result = await cryptoAPI.subtle.digest('SHA-256', bytes);
    return Array.from(new Uint8Array(result), function (value) { return value.toString(16).padStart(2, '0'); }).join('');
  }

  function archiveIndex(archive) {
    if (!isObject(archive) || archive.format !== 'nextpage.archive.v1' || !Array.isArray(archive.conversations)) fail('请先导入有效的聊天档案。');
    var index = new Map();
    archive.conversations.forEach(function (conversation) {
      conversation.messages.forEach(function (message) {
        var key = refKey(conversation.id, message.id);
        if (index.has(key)) fail('档案有重复来源 ID，无法生成可靠引用。');
        index.set(key, { conversation: conversation, message: message });
      });
    });
    return index;
  }

  function markdownInline(value) {
    return String(value).replace(/\r?\n/g, ' ').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/([\\`*_{}\[\]()#+.!|~])/g, '\\$1');
  }

  function fenced(text) {
    var runs = String(text).match(/`+/g) || [];
    var length = runs.reduce(function (max, run) { return Math.max(max, run.length + 1); }, 3);
    var fence = '`'.repeat(length);
    return fence + 'text\n' + text + '\n' + fence;
  }

  async function createHandoff(archive, entries, title) {
    var index = archiveIndex(archive);
    if (!Array.isArray(entries) || !entries.length) fail('请先添加至少一条带原文依据的接力事项。');
    title = safeString(title, '聊天接力');
    var sources = { format: 'nextpage.sources.v1', generator: 'NextPage ' + VERSION, title: title, createdAt: new Date().toISOString(), entries: [] };
    var ids = new Set();
    for (var i = 0; i < entries.length; i++) {
      var input = entries[i];
      if (!isObject(input) || !own(CATEGORIES, input.category)) fail('接力事项分类无效。');
      if (typeof input.note !== 'string' || !input.note.trim()) fail('每条接力事项都需要整理说明。');
      if (!Array.isArray(input.refs) || !input.refs.length) fail('每条接力事项都需要至少一处原文依据。');
      var id = safeString(input.id, 'entry-' + (i + 1));
      if (ids.has(id)) fail('接力事项 ID 重复：' + id);
      ids.add(id);
      var entry = { id: id, category: input.category, note: input.note, refs: [] };
      var selected = new Set();
      for (var j = 0; j < input.refs.length; j++) {
        var ref = input.refs[j];
        if (!isObject(ref) || typeof ref.conversationId !== 'string' || typeof ref.messageId !== 'string') fail('原文引用缺少会话或消息 ID。');
        var key = refKey(ref.conversationId, ref.messageId);
        if (selected.has(key)) continue;
        selected.add(key);
        var found = index.get(key);
        if (!found) fail('原文引用不存在：' + ref.conversationId + ' / ' + ref.messageId);
        var message = found.message;
        entry.refs.push({
          conversationId: found.conversation.id,
          conversationTitle: found.conversation.title,
          messageId: message.id,
          sourceMessageId: message.sourceMessageId,
          sourceName: archive.sourceName,
          role: message.role,
          text: message.text,
          createdAt: message.createdAt,
          parentId: message.parentId,
          onCurrentBranch: message.onCurrentBranch,
          attachments: JSON.parse(JSON.stringify(message.attachments || [])),
          warnings: (message.warnings || []).slice(),
          sha256: await sha256(message.text)
        });
      }
      sources.entries.push(entry);
    }

    var evidence = new Map();
    var lines = [
      '# ' + markdownInline(title), '',
      '生成时间：' + sources.createdAt, '',
      '本文件的分类和整理说明由整理者填写。引用匹配不等于结论已获确认；请结合原话、角色和分支核对。', '',
      'SHA-256 只校验解析后的引用文本是否一致，不证明原始导出真实、完整或结论正确。', '',
      '## 接力事项', ''
    ];
    sources.entries.forEach(function (entry, entryIndex) {
      lines.push('### ' + (entryIndex + 1) + '. ' + CATEGORIES[entry.category] + '（整理者标记）', '');
      lines.push('整理说明：', '', fenced(entry.note), '');
      var links = entry.refs.map(function (ref) {
        var key = refKey(ref.conversationId, ref.messageId);
        if (!evidence.has(key)) evidence.set(key, { label: 'S' + (evidence.size + 1), ref: ref });
        var label = evidence.get(key).label;
        return '[' + label + '](#' + label.toLowerCase() + ')';
      });
      lines.push('原文依据：' + links.join('、'), '');
    });
    lines.push('## 原文依据', '');
    evidence.forEach(function (item) {
      var ref = item.ref;
      lines.push('### ' + item.label, '');
      lines.push('- 会话：' + markdownInline(ref.conversationTitle));
      lines.push('- 角色：' + markdownInline(ref.role));
      lines.push('- 时间：' + markdownInline(ref.createdAt || '导出未提供有效时间'));
      lines.push('- 分支：' + (ref.onCurrentBranch ? '导出标记的当前分支' : '未标记为当前分支，请核对'));
      lines.push('- 来源文件：' + markdownInline(ref.sourceName));
      lines.push('- 会话 ID：' + markdownInline(ref.conversationId));
      lines.push('- 节点／引用 ID：' + markdownInline(ref.messageId));
      if (ref.sourceMessageId && ref.sourceMessageId !== ref.messageId) lines.push('- 原始消息 ID：' + markdownInline(ref.sourceMessageId));
      lines.push('- 文本 SHA-256：' + ref.sha256, '', fenced(ref.text), '');
      if (ref.attachments.length) {
        lines.push('附件引用（未包含文件内容）：', '');
        ref.attachments.forEach(function (attachment) { lines.push('- ' + markdownInline(attachment.name) + ' · ' + markdownInline(attachment.type) + ' · ' + markdownInline(attachment.reference || '无可用标识')); });
        lines.push('');
      }
      if (ref.warnings.length) lines.push('解析提示：' + ref.warnings.map(markdownInline).join(' '), '');
    });
    return { markdown: lines.join('\n'), sources: sources };
  }

  async function verifySources(sources, archive) {
    if (!isObject(sources) || sources.format !== 'nextpage.sources.v1' || !Array.isArray(sources.entries)) fail('请选择 NextPage 导出的 sources.json。');
    var index = archiveIndex(archive);
    var result = { results: [], counts: { matched: 0, changed: 0, missing: 0 } };
    for (var i = 0; i < sources.entries.length; i++) {
      var entry = sources.entries[i];
      if (!isObject(entry) || !Array.isArray(entry.refs)) fail('来源索引包含无效的事项或引用列表。');
      for (var j = 0; j < entry.refs.length; j++) {
        var ref = entry.refs[j];
        if (!isObject(ref) || typeof ref.conversationId !== 'string' || typeof ref.messageId !== 'string') fail('来源索引缺少有效的会话／消息 ID。');
        var item = { entryId: entry.id, conversationId: ref.conversationId, messageId: ref.messageId, status: 'matched', detail: '' };
        var found = index.get(refKey(ref.conversationId, ref.messageId));
        if (typeof ref.text !== 'string' || typeof ref.sha256 !== 'string' || !/^[a-f0-9]{64}$/.test(ref.sha256) || await sha256(ref.text) !== ref.sha256) {
          item.status = 'changed';
          item.detail = '来源包自身的文本与 SHA-256 不一致或不完整，请核对来源包。';
        } else if (!found) {
          item.status = 'missing';
          item.detail = '本次导入未见这条来源；不能据此判断原消息已经删除或决定已被撤回。';
        } else {
          var changes = [];
          var message = found.message;
          if (message.text !== ref.text) changes.push('文本');
          if (message.role !== ref.role) changes.push('说话人角色');
          if (message.createdAt !== ref.createdAt) changes.push('时间');
          if (message.parentId !== ref.parentId) changes.push('父节点');
          if (message.onCurrentBranch !== ref.onCurrentBranch) changes.push('当前分支标记');
          if (message.sourceMessageId !== ref.sourceMessageId) changes.push('原始消息 ID');
          if (JSON.stringify(message.attachments || []) !== JSON.stringify(ref.attachments || [])) changes.push('附件引用');
          if (changes.length) { item.status = 'changed'; item.detail = changes.join('、') + '与来源包不同；已保留旧引用供人工核对。'; }
          else item.detail = '引用文本及所记录的角色、时间、分支和附件引用与本次导入一致；未验证结论含义或档案完整性。';
        }
        result.results.push(item);
        result.counts[item.status]++;
      }
    }
    return result;
  }

  return { VERSION: VERSION, normalizeExport: normalizeExport, createHandoff: createHandoff, verifySources: verifySources, sha256: sha256 };
});

