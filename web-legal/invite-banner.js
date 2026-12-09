(function () {
  var params = new URLSearchParams(window.location.search);
  var raw = params.get('code') || params.get('invite') || '';
  var code = raw.trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
  if (code.length < 4 || code.length > 16) return;

  var banner = document.getElementById('invite-banner');
  var codeEl = document.getElementById('invite-code-val');
  var copyBtn = document.getElementById('invite-copy-btn');
  var openBtn = document.getElementById('invite-open-btn');
  if (!banner || !codeEl || !copyBtn || !openBtn) return;

  var lang = (document.documentElement.getAttribute('lang') || 'ja').toLowerCase();
  var isEn = lang.indexOf('en') === 0;
  var copiedLabel = isEn ? 'Copied' : 'コピー済み';
  var defaultCopyLabel = isEn ? 'Copy' : 'コピー';

  var storeUrl = 'https://play.google.com/store/apps/details?id=com.garanapop.coupleswipeapp';
  var isAndroid = /Android/i.test(navigator.userAgent || '');
  var encodedCode = encodeURIComponent(code);
  var deepLink = isAndroid
    ? 'intent://?code=' +
      encodedCode +
      '#Intent;scheme=couple-swipe-app;package=com.garanapop.coupleswipeapp;S.browser_fallback_url=' +
      encodeURIComponent(storeUrl) +
      ';end'
    : 'couple-swipe-app://?code=' + encodedCode;

  codeEl.textContent = code;
  openBtn.setAttribute('href', deepLink);
  banner.classList.add('visible');

  copyBtn.addEventListener('click', function () {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard
        .writeText(code)
        .then(function () {
          copyBtn.textContent = copiedLabel;
          setTimeout(function () {
            copyBtn.textContent = defaultCopyLabel;
          }, 2000);
        })
        .catch(function () {});
    }
  });
})();
