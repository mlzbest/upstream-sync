// ═══ 自包含 CatVod spider：盘搜云搜（so.252035.xyz）═══
// 零网络依赖：import 全部走映侠内置 assets://js/lib/*（QuickJS 本地库）
// 网络调用走 globalThis.http()（QuickJS 注入的全局），参数：
//   http(url, { method, body, headers, timeout, allowError, buffer })
// 返回：{ code, content, headers }（content 是字符串）
// 入口：export default spider，方法 init/home/category/detail/search/play
// 映侠侧配置（sites 条目）：
//   api   = 本文件的 CDN 地址
//   ext.url = https://so.252035.xyz    （盘搜服务根，可改）
//   ext.types = quark,baidu,aliyun,magnet （可裁）
//   ext.needPwd = 1                     （提取码拼进 url 尾巴）

// 全局配置（由 init 注入）
let _root = 'https://so.252035.xyz';
let _types = ['quark','aliyun','baidu','uc','tianyi','xunlei','123','115','mobile','magnet','ed2k'];
let _needPwd = true;
let _username = '';
let _password = '';
let _token = '';
let _tokenExpiresAt = 0;
const PANSOU_TYPE_LABEL   = { quark:'夸克', aliyun:'阿里', baidu:'百度', uc:'UC',
                              tianyi:'天翼', xunlei:'迅雷', '123':'123云盘',
                              '115':'115', mobile:'移动', magnet:'磁力', ed2k:'电驴' };
const PANSOU_MAX = 400;

// 封装 http()：POST JSON
function postJSON(url, body, headers) {
    var opts = {
        method: 'POST',
        body: JSON.stringify(body),
        headers: headers || {},
        timeout: 30000,
        allowError: true
    };
    var r = globalThis.http(url, opts);
    var text = String(r && r.content || '');
    var code = Number(r && r.code || 0);
    if (code >= 400) throw new Error('HTTP ' + code);
    return text ? JSON.parse(text) : {};
}

function ensureToken() {
    if (!_username || !_password) return '';
    if (_token && _tokenExpiresAt > Date.now() + 60000) return _token;
    try {
        var body = postJSON(_root + '/api/auth/token',
            { username: _username, password: _password },
            { 'Content-Type': 'application/json' });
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

const spider = {
    init: function (extend, requestHeaders) {
        if (extend) {
            var r = String(extend.url      || '').replace(/\/+$/, '');
            if (r) _root = r;
            var t = String(extend.types    || '').split(',').map(s=>s.trim().toLowerCase()).filter(Boolean);
            if (t.length) _types = t;
            _needPwd  = String(extend.needPwd   || '1') !== '0';
            _username = String(extend.username  || '');
            _password = String(extend.password  || '');
        }
        console.log && console.log('[PanSou] init root=', _root, 'types=', _types.join(','), 'needPwd=', _needPwd);
    },

    home: function () {
        return { ret: '1', data: [] };
    },

    category: function () {
        return { ret: '1', class_data: [], vod_data: [] };
    },

    search: function (key, pg, ext) {
        if (!key) return { ret: '1', list: [] };
        var payload = { kw: key, res: 'merge', src: 'all', cloud_types: _types };
        var headers = { 'Content-Type': 'application/json', 'Accept': 'application/json' };
        var tok = ensureToken();
        if (tok) headers.Authorization = 'Bearer ' + tok;
        var resp = postJSON(_root + '/api/search', payload, headers);
        var data = resp.data || resp;
        var merged = (data && data.merged_by_type) || {};
        var out = [];
        Object.keys(merged).forEach((typeKey) => {
            if (out.length >= PANSOU_MAX) return;
            var dt = String(typeKey || '').toLowerCase();
            var slice = toListItems(merged[typeKey], dt, key);
            out = out.concat(slice.slice(0, PANSOU_MAX - out.length));
        });
        return { ret: '1', list: out };
    },

    detail: function (id) {
        return {
            ret: '1',
            data: { vod_name: '网盘直链', vod_content: '', vod_play_from: 'tv', vod_play_url: '' }
        };
    },

    play: function (id) {
        var parts = String(id || '').split('|');
        var url   = parts[1] || '';
        var pwd   = parts[2] || '';
        var playFrom = /magnet:/.test(url) ? 'magnet' : /ed2k:/.test(url) ? 'ed2k' : 'tv';
        return {
            ret: '1',
            data: {
                vod_name:       (parts[0] || '网盘') + ' 直链',
                vod_play_from:  playFrom,
                vod_play_url:   url + (pwd ? ('\n' + pwd) : '')
            }
        };
    },

    // drpy2 兼容别名（同步）
    getHome:     function () { return this.home(); },
    getCategory: function () { return this.category(); },
    getSearch:   function (k, p) { return this.search(k, p); },
    getDetail:   function (i) { return this.detail(i); },
    getPlay:     function (i) { return this.play(i); }
};

export default spider;
