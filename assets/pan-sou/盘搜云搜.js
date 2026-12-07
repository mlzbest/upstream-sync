// ═══ drpy2 规则：盘搜云搜（vvee.ccwu.cc 同源 so.252035.xyz 盘搜聚合服务）═══
//
// 用途：在映侠 drpy 源里搜索并直接列出网盘链接（夸克/百度/迅雷/磁力等），
//       用户点进条目 → 拿到网盘直链 → 选网盘源（csp_CloudDrive / csp_XPan）播放。
//
// 接口：POST {ext.url}/api/search   body: {kw, res, src, cloud_types}
// 返回：body.data.merged_by_type = { "quark":[{url,note,password,source,...}], "baidu":[...], "magnet":[...] }
//
// 映侠侧配置（订阅 JSON 的 sites 条目，见 盘搜云搜.json）：
//   ext.url = https://so.252035.xyz     （盘搜服务根）
//   ext.types = quark,baidu,aliyun,magnet   （可选，默认全部）
//   ext.needPwd = 1                     （可选，默认 1，把提取码拼进 url 尾巴）
//
// 说明：so.252035.xyz 默认匿名可搜；填了 username/password 才发 /api/auth/token 取 Bearer。

var doc = { class: 'PanSouSpider', extends: 'Drpy2' };

const PANSOU_DEFAULT_TYPES = ['quark','aliyun','baidu','uc','tianyi','xunlei','123','115','mobile','magnet','ed2k'];
const PANSOU_TYPE_LABEL   = { quark:'夸克', aliyun:'阿里', baidu:'百度', uc:'UC',
                              tianyi:'天翼', xunlei:'迅雷', '123':'123云盘',
                              '115':'115', mobile:'移动', magnet:'磁力', ed2k:'电驴' };
const PANSOU_MAX = 400;   // 单次搜索最多列多少条，防刷屏

doc.init = function (extend, requestHeaders) {
    this.root     = (extend && String(extend.url || '').replace(/\/+$/, '')) || 'https://so.252035.xyz';
    var typesRaw  = (extend && String(extend.types  || ''));
    var needPwd   = (extend && String(extend.needPwd  || '1'));
    this.cloudTypes = typesRaw
        ? typesRaw.split(',').map(s => s.trim().toLowerCase()).filter(Boolean)
        : PANSOU_DEFAULT_TYPES.slice();
    this.needPwd = needPwd !== '0';
    this.username = (extend && String(extend.username || ''));
    this.password = (extend && String(extend.password || ''));
    this.token = '';
    this.tokenExpiresAt = 0;
    // drpy2 要求 doc 里能直接访问 host
    this.host = this.root;
};

doc.getHome = async function () {
    return { ret: '1', home_data: [] };
};

doc.getCategory = async function () {
    return { ret: '1', class_data: [], home_data: [] };
};

// 把搜索条目展开成 drpy 列表项
function toListItems(entries, diskType, kw, base) {
    var items = [];
    (Array.isArray(entries) ? entries : []).forEach((e) => {
        var url = String((e && (e.url || e.link || e.href)) || '').trim();
        if (!url) return;
        var note    = String((e && (e.note || e.name || e.title || e.work_title)) || kw).trim() || kw || '盘搜资源';
        var pwd     = String((e && (e.password || e.pwd || e.passcode || e.code)) || '').trim();
        var source  = String((e && (e.source || e.channel)) || '').trim();
        var label   = PANSOU_TYPE_LABEL[diskType] || diskType;
        var display = label + ' · ' + note + (source ? ' · 源:' + source : '');
        var playUrl = url;
        if (doc.needPwd && pwd) playUrl = url + '\n' + pwd;
        items.push({
            vod_id:       label + '|' + url + '|' + pwd,
            vod_name:     display,
            vod_pic:      '',
            vod_remarks:  diskType + (pwd ? (' 提取码:' + pwd) : ''),
            vod_url:      playUrl,
            vod_content:  (note + '\n\n' + url + (pwd ? ('\n提取码: ' + pwd) : '') + (source ? ('\n来源: ' + source) : '')).trim(),
            vod_type:     diskType,
            vod_from:     label,
            vod_play_url: ''
        });
    });
    return items;
}

// POST /api/search
doc.getSearch = async function (key, pg) {
    if (!key) return { ret: '1', list: [] };
    var payload = {
        kw: key,
        res: 'merge',
        src: 'all',
        cloud_types: this.cloudTypes
    };
    var headers = { 'Content-Type': 'application/json', 'Accept': 'application/json' };
    // 可选鉴权
    if (this.username && this.password) {
        var auth = await this.ensureToken(headers, payload);
        if (auth) headers.Authorization = 'Bearer ' + auth;
    }
    var resp = await request(this.root + '/api/search', {
        method: 'POST',
        data: JSON.stringify(payload),
        headers: headers,
        dataType: 'json'
    });
    var body = (resp && (resp.body || resp.data)) || resp || {};
    var data = body.data || body;
    var merged = (data && data.merged_by_type) || {};
    var out = [];
    Object.keys(merged).forEach((typeKey) => {
        if (out.length >= PANSOU_MAX) return;
        var dt = String(typeKey || '').toLowerCase();
        var links = merged[typeKey];
        var slice = toListItems(links, dt, key, this.root);
        out = out.concat(slice.slice(0, PANSOU_MAX - out.length));
    });
    return { ret: '1', list: out };
};

// drpy2 里 search 一般由 getSearch 处理；部分引擎用 doc.search 别名
doc.search = doc.getSearch;

doc.getDetail = async function () {
    // 网盘链接没有「详情」页；直接走播放
    return { ret: '1', data: { vod_name: '网盘直链', vod_content: '', vod_play_from: 'tv', vod_play_url: '' } };
};

doc.getPlay = async function (detail) {
    // detail 由点击条目时透传：vod_url 形如 "https://pan.xxx/xx\n提取码"
    var raw = String(detail && (detail.vod_url || detail.vod_play_url || ''));
    var lines = raw.split('\n').map(s => s.trim()).filter(Boolean);
    var url = lines[0] || raw;
    var pwd = lines.length > 1 ? lines[1] : '';
    // 让 csp_CloudDrive / csp_XPan 接管；磁力/电驴走 playerType=2
    var playFrom = /magnet:/.test(url) ? 'magnet' : /ed2k:/.test(url) ? 'ed2k' : 'tv';
    return {
        ret: '1',
        data: {
            vod_name:        String(detail && detail.vod_name || '网盘链接'),
            vod_play_from:  playFrom,
            vod_play_url:   url + (pwd ? ('\n' + pwd) : '')
        }
    };
};

// 可选鉴权：POST /api/auth/token 拿 Bearer
async function ensureToken(headers, payload) {
    if (!this.username || !this.password) return '';
    if (this.token && this.tokenExpiresAt > Date.now() + 60000) return this.token;
    try {
        var r = await request(this.root + '/api/auth/token', {
            method: 'POST',
            data: JSON.stringify({ username: this.username, password: this.password }),
            headers: { 'Content-Type': 'application/json' },
            dataType: 'json'
        });
        var body = (r && (r.body || r.data)) || r || {};
        this.token = String(body.token || body.access_token || '');
        this.tokenExpiresAt = Number(body.expires_at || 0);
        return this.token;
    } catch (e) {
        console.warn && console.warn('[pan] token fetch failed', e && e.message);
        return '';
    }
}
doc.ensureToken = ensureToken;

export default doc;
