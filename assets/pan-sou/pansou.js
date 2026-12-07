// ═══ 自包含 CatVod spider：盘搜云搜（so.252035.xyz）═══
// 网络走 globalThis.req(url, options)（映侠 QuickJS 注入的全局）
// 参考 AppRJ.js / App88.js 的内置 spider 写法
//   req(url, { method, body, headers, timeout })  →  { code, content, headers }
// content 是字符串；code >= 400 时 content 仍可读
// 入口：export default spider，方法 init/home/category/detail/search/play
// 映侠侧配置（sites 条目）：
//   api   = 本文件的 CDN 地址
//   ext.url = https://so.252035.xyz    （盘搜服务根，可改）
//   ext.types = quark,baidu,aliyun,magnet （可裁）
//   ext.needPwd = 1                     （提取码拼进 url 尾巴）

let _root = 'https://so.252035.xyz';
let _types = ['quark','aliyun','baidu','uc','tianyi','xunlei','123','115','mobile','magnet','ed2k'];
let _needPwd = true;
let _referer = 'https://vvee.ccwu.cc/';
let _username = '';
let _password = '';
let _token = '';
let _tokenExpiresAt = 0;
const PANSOU_TYPE_LABEL   = { quark:'夸克', aliyun:'阿里', baidu:'百度', uc:'UC',
                              tianyi:'天翼', xunlei:'迅雷', '123':'123云盘',
                              '115':'115', mobile:'移动', magnet:'磁力', ed2k:'电驴' };
const PANSOU_MAX = 400;

function postJSON(url, body, headers, maxRetry) {
    maxRetry = (typeof maxRetry === 'number') ? maxRetry : 3;
    var lastErr = '';
    for (var attempt = 1; attempt <= maxRetry; attempt++) {
        var opts = {
            method: 'POST',
            body: JSON.stringify(body),
            headers: headers || {},
            timeout: 30000
        };
        var r;
        try {
            // 兼容多种注入方式：prelude 把 req 挂到 globalThis，但 QuickJS 里
            // globalThis 标识符未必是全局变量。优先走裸 req，回退到 globalThis。
            if (typeof req === 'function') { r = req(url, opts); }
            else if (typeof globalThis !== 'undefined' && typeof globalThis.req === 'function') { r = globalThis.req(url, opts); }
            else { throw new Error('req 未注入（QuickJS 引擎缺网络函数）'); }
        } catch (e) {
            if (e && e.message && e.message.indexOf('req 未注入') === 0) throw e;
            lastErr = '网络异常 ' + (e && e.message || e);
            if (attempt < maxRetry) { continue; }
            throw new Error(lastErr);
        }
        if (!r) { lastErr = '空响应'; continue; }
        var text = String(r.content || '');
        var code = Number(r.code || 0);
        if (code === 0 && !text) { lastErr = 'HTTP 0 空响应'; continue; }
        if (code >= 400) {
            // 403 通常是反爬/鉴权问题，重试无意义；400/5xx 多为服务抖，重试
            if (code === 403) throw new Error('HTTP 403 ' + text.slice(0, 120));
            lastErr = 'HTTP ' + code + ' ' + text.slice(0, 120);
            if (attempt < maxRetry) { continue; }
            throw new Error(lastErr);
        }
        if (!text) { lastErr = 'HTTP ' + code + ' 空 body'; continue; }
        try { return JSON.parse(text); }
        catch (je) { lastErr = 'JSON 解析失败: ' + je; continue; }
    }
    throw new Error(lastErr || '重试 ' + maxRetry + ' 次失败');
}

function ensureToken() {
    if (!_username || !_password) return '';
    if (_token && _tokenExpiresAt > Date.now() + 60000) return _token;
    try {
        var body = postJSON(_root + '/api/auth/token',
            { username: _username, password: _password },
            { 'Content-Type': 'application/json', 'Accept': 'application/json',
              'User-Agent': 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X)',
              'Referer': _referer });
        _token = String(body.token || body.access_token || '');
        _tokenExpiresAt = Number(body.expires_at || 0);
        return _token;
    } catch (e) {
        return '';
    }
}

function toListItems(entries, diskType, kw) {
    var items = [];
    var arr = Array.isArray(entries) ? entries : [];
    arr.forEach((e) => {
        var url = String((e && (e.url || e.link || e.href)) || '').trim();
        if (!url) return;
        var note   = String((e && (e.note || e.name || e.title || e.work_title)) || kw).trim() || kw || '盘搜资源';
        var pwd    = String((e && (e.password || e.pwd || e.passcode || e.code)) || '').trim();
        var source = String((e && (e.source || e.channel)) || '').trim();
        var label  = PANSOU_TYPE_LABEL[diskType] || diskType;
        var display = label + ' · ' + note + (source ? ' · 源:' + source : '');
        var playUrl = url + (_needPwd && pwd ? ('\n' + pwd) : '');
        items.push({
            vod_id:       label + '|' + url + '|' + pwd,
            vod_name:     display,
            vod_pic:      '',
            vod_remarks:  diskType + (pwd ? ('  提取码:' + pwd) : ''),
            vod_url:      playUrl,
            vod_content:  (note + '\n' + url + (pwd ? ('\n提取码: ' + pwd) : '')).trim(),
            vod_type:     diskType,
            vod_from:     label,
            vod_play_url: playUrl
        });
    });
    return items;
}

export default {
    init: function (extend) {
        var cfg = extend;
        if (typeof cfg === 'string') { try { cfg = JSON.parse(cfg || '{}'); } catch (e) { cfg = {}; } }
        if (cfg) {
            var r = String(cfg.url || '').replace(/\/+$/, '');
            if (r) _root = r;
            var t = String(cfg.types || '').split(',').map(function(s){return s.trim().toLowerCase();}).filter(Boolean);
            if (t.length) _types = t;
            _needPwd  = String(cfg.needPwd || '1') !== '0';
            _referer  = String(cfg.referer || 'https://vvee.ccwu.cc/');
            _username = String(cfg.username || '');
            _password = String(cfg.password || '');
        }
        console.log && console.log('[PanSou] init root=', _root, 'types=', _types.join(','), 'needPwd=', _needPwd);
    },

    home: function () {
        return { class: [], list: [], filters: {} };
    },

    category: function (tid, pg, filter, extend) {
        return { list: [], page: Number(pg || 1), pagecount: 1, limit: 20, total: 0 };
    },

    search: function (key, pg, extend) {
        if (!key) return { list: [] };
        var payload = { kw: key, res: 'merge', src: 'all', cloud_types: _types };
            var headers = { 'Content-Type': 'application/json', 'Accept': 'application/json',
                        'User-Agent': 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X)',
                        'Referer': _referer };
        var tok = ensureToken();
        if (tok) headers.Authorization = 'Bearer ' + tok;
        var resp;
        try { resp = postJSON(_root + '/api/search', payload, headers); }
        catch (e) {
            console.warn && console.warn('[PanSou] search failed:', e && e.message);
            return { list: [], error: String(e && e.message || e) };
        }
        var data = resp && (resp.data || resp);
        var merged = (data && data.merged_by_type) || {};
        var out = [];
        Object.keys(merged).forEach(function(typeKey) {
            if (out.length >= PANSOU_MAX) return;
            var dt = String(typeKey || '').toLowerCase();
            var slice = toListItems(merged[typeKey], dt, key);
            out = out.concat(slice.slice(0, PANSOU_MAX - out.length));
        });
        return { list: out, page: 1, pagecount: 1, limit: PANSOU_MAX, total: out.length };
    },

    // id 形如 "类型|url|pwd"，由 search 的 vod_id 透传过来
    detail: function (id) {
        var parts = String(id || '').split('|');
        var label = parts[0] || '网盘';
        var url   = parts[1] || '';
        var pwd   = parts[2] || '';
        var isMagnet = /magnet:/.test(url);
        var isEd2k   = /ed2k:/.test(url);
        var playFrom = isMagnet ? '磁力' : isEd2k ? '电驴' : '网盘';
        // v11：按网盘类型给「一键转存」指令，操作最少
        var driveName = label;
        var steps = isMagnet
            ? ['复制下方磁力链接', '打开本地播放器（nPlayer / proPlayer / 115）', '粘贴磁力链接 → 下载后本地播放']
            : isEd2k
            ? ['复制下方电驴链接', '打开本地下载器（电驴 / 比特流）', '粘贴 → 下载后播放']
            : ['复制下方网盘链接' + (pwd ? '（提取码 ' + pwd + '）' : ''),
               '打开「' + driveName + '」App → 粘贴链接 → 转存到「我的网盘」',
               '回映侠 → 「云盘源」→ 找到该文件 → 点播（tvbox-files:// 内置流）'];
        var hint = steps.map(function(s, i){ return (i+1) + '. ' + s; }).join('\n');
        var content =
            '链接:\n' + url +
            (pwd ? '\n提取码: ' + pwd : '') +
            '\n\n' + hint +
            '\n\n说明: 网盘外部分享链接无法在映侠内直接播，转存到你已登录的云盘后，云盘源自动列出可点。';
        return { list: [{
            vod_id:       id,
            vod_name:     label + ' · 直链',
            vod_pic:      '',
            vod_remarks:  pwd ? ('码:' + pwd) : playFrom,
            vod_content:  content,
            vod_play_from:  playFrom,
            vod_play_url:   url + (pwd ? ('\n' + pwd) : '')
        }] };
    },

    // v11 播放：
    // ① 命中云盘（id 带 CLOUD| 前缀）→ 返回 tvbox-files://（App 内置流播放）
    // ② 其他 → 返回空 url + 一键转存引导
    play: function (id) {
        var parts = String(id || '').split('|');
        var hasCloud = parts[0] === 'CLOUD';
        if (hasCloud) {
            // CLOUD|driveKey|fileId|fileName
            var driveKey = parts[1] || 'quark';
            var fileId   = parts[2] || '';
            var fileName = parts[3] || '';
            return { parse: 0,
                     url: 'tvbox-files://file?drive=' + driveKey +
                          '&id=' + encodeURIComponent(fileId) +
                          '&name=' + encodeURIComponent(fileName),
                     header: {} };
        }
        var url   = parts[1] || '';
        var pwd   = parts[2] || '';
        var isMagnet = /magnet:/.test(url);
        var isEd2k = /ed2k:/.test(url);
        var driveName = isMagnet ? '本地播放器' : isEd2k ? '本地下载器' : '对应网盘 App';
        var hint = (isMagnet ? '磁力' : isEd2k ? '电驴' : '网盘') +
                   '链接请复制到 ' + driveName + ' 转存/下载后播放' +
                   (pwd ? '（提取码:' + pwd + '）' : '');
        return { parse: 0, url: '', msg: hint };
    }
};
