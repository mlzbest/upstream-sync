// ═══ 探针 spider：排查 QuickJS 注入了哪些全局函数 ═══
// 用途：在映侠里加一个源指向本文件，进搜索页看控制台日志
// 日志会打出所有可用的网络函数名，方便判断该用哪个

export default {
    init: function (extend) {
        var names = [];
        ['req','request','http','fetch','XMLHttpRequest','_http','__host','globalThis'].forEach(function(n) {
            var v;
            try { v = eval(n); } catch (e) { v = undefined; }
            names.push(n + ':' + (typeof v));
        });
        console.log('[probe] 全局函数类型 => ' + names.join('  '));

        // 直接试 req
        try {
            if (typeof req === 'function') {
                var r = req('https://httpbin.org/get', { method: 'GET', timeout: 8000 });
                console.log('[probe] req() OK code=' + (r && r.code) + ' content=' + String(r && r.content).slice(0, 80));
            } else {
                console.log('[probe] req 不是函数，类型=' + (typeof req));
            }
        } catch (e) {
            console.log('[probe] req() 调用失败: ' + (e && e.message));
        }
        try {
            if (typeof globalThis !== 'undefined' && typeof globalThis.req === 'function') {
                var r2 = globalThis.req('https://httpbin.org/get', { method: 'GET', timeout: 8000 });
                console.log('[probe] globalThis.req() OK code=' + (r2 && r2.code));
            } else {
                console.log('[probe] globalThis.req 不可用, globalThis=' + (typeof globalThis));
            }
        } catch (e) {
            console.log('[probe] globalThis.req() 失败: ' + (e && e.message));
        }
    },

    home: function () { return { class: [], list: [], filters: {} }; },

    search: function (key, pg, extend) {
        // 把 key 也打到日志里，方便确认搜索确实被触发
        console.log('[probe] search key=' + key);
        return { list: [] };
    },

    play: function (id) {
        return { vod_name: 'probe', vod_play_from: 'tv', vod_play_url: '' };
    },

    detail: function (id) { return { vod_name: 'probe', vod_content: '' }; }
};
