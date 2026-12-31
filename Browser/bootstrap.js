/*
 * Seerr Integration: loads the Requests page into Jellyfin Web.
 *
 * Registered through the JavaScript Injector plugin, which runs it once a user is signed in.
 * The page itself is served by this plugin, to signed-in users only and versioned, so an upgrade
 * replaces it without re-registering anything here. A script tag cannot carry the login, so the
 * page is asked for with it and then run.
 *
 * Written in ES5 on purpose. JavaScript Injector serves every plugin's script from one file, so
 * syntax an older TV browser cannot parse would break the other scripts too.
 */
(function () {
    'use strict';

    if (window.__seerrIntegrationLoader) {
        return;
    }

    window.__seerrIntegrationLoader = true;

    var VERSION = '__SEERR_INTEGRATION_VERSION__';
    var attempts = 0;

    function login(client) {
        var headers = {};
        if (!client || typeof client.getUrl !== 'function' || typeof client.accessToken !== 'function' || !client.accessToken()) {
            return null;
        }

        if (typeof client.setRequestHeaders === 'function') {
            client.setRequestHeaders(headers);
        }

        if (!headers.Authorization) {
            headers.Authorization = 'MediaBrowser Token="' + client.accessToken() + '"';
        }

        return headers;
    }

    function failed() {
        // The plugin was removed or switched off while this loader stayed registered.
        console.warn('Seerr Integration: the Requests page could not be loaded.');
    }

    function run(code) {
        var script = document.createElement('script');
        script.setAttribute('data-version', VERSION);
        script.textContent = code + '\n//# sourceURL=seerr-integration.js';
        document.head.appendChild(script);
    }

    function load() {
        var client = window.ApiClient;
        var headers = login(client);
        if (!headers) {
            // JavaScript Injector waits for sign-in, so ApiClient is normally ready already.
            if (++attempts < 40) {
                setTimeout(load, 250);
            }

            return;
        }

        var request = new XMLHttpRequest();
        request.open('GET', client.getUrl('Plugins/SeerrIntegration/Client/seerr-integration.js', { v: VERSION }));
        Object.keys(headers).forEach(function (name) {
            request.setRequestHeader(name, headers[name]);
        });
        request.onload = function () {
            // Anything else that answers 200, such as a proxy's own sign-in page, is not run.
            if (request.status === 200 && /javascript/i.test(request.getResponseHeader('Content-Type') || '')) {
                run(request.responseText);
            } else {
                failed();
            }
        };
        request.onerror = failed;
        request.send();
    }

    load();
})();
