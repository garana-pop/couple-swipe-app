(function () {
  var lang = (document.documentElement.getAttribute('lang') || 'ja').toLowerCase();
  var isEn = lang.indexOf('en') === 0;

  var msg = isEn
    ? {
        framedWarning: 'For your security, please open this page directly in a new browser tab instead of inside an embedded frame.',
        signedInAs: 'Signed in as: ',
        redirecting: 'Redirecting to Google Sign-In...',
        loginFailed: 'Failed to start sign-in. Please try again.',
        signedOut: 'Signed out.',
        confirmDelete: 'Are you sure you want to permanently delete your account and all data? This cannot be undone.',
        deleting: 'Deleting account...',
        deleteFailed: 'Deletion failed. Please sign in again and retry.',
        deleted: 'Your account and all associated data have been permanently deleted. Thank you for using Kotaeai.',
      }
    : {
        framedWarning: 'セキュリティ保護のため、埋め込みフレーム内では削除操作を行えません。ブラウザの新しいタブで直接このページを開いてください。',
        signedInAs: 'ログイン中: ',
        redirecting: 'Google ログイン画面へ移動します...',
        loginFailed: 'ログインの開始に失敗しました。もう一度お試しください。',
        signedOut: 'ログアウトしました。',
        confirmDelete: '本当にアカウントとすべてのデータを完全削除しますか？この操作は取り消せません。',
        deleting: '削除処理を実行しています...',
        deleteFailed: '削除に失敗しました。再度ログインしてお試しください。',
        deleted: 'アカウントおよび関連データをすべて削除しました。ご利用ありがとうございました。',
      };

  var signedOutView = document.getElementById('signed-out-view');
  var signedInView = document.getElementById('signed-in-view');
  var userInfo = document.getElementById('user-info');
  var statusEl = document.getElementById('status');
  var btnLogin = document.getElementById('btn-login');
  var btnDelete = document.getElementById('btn-delete');
  var btnLogout = document.getElementById('btn-logout');

  function setStatus(text, isError) {
    if (!statusEl) return;
    statusEl.textContent = text;
    statusEl.className = isError ? 'err' : 'ok';
  }

  // Clickjacking protection: disable destructive controls if embedded in an iframe
  var isFramed = false;
  try {
    isFramed = window.top !== window.self;
  } catch (e) {
    isFramed = true;
  }

  if (isFramed) {
    if (signedOutView) signedOutView.style.display = 'none';
    if (signedInView) signedInView.style.display = 'none';
    setStatus(msg.framedWarning, true);
    return;
  }

  // Clean up any legacy Supabase sessions stored in shared GitHub Pages localStorage
  try {
    var keysToRemove = [];
    for (var i = 0; i < window.localStorage.length; i++) {
      var k = window.localStorage.key(i);
      if (k && (k.indexOf('sb-zfnbyxntyxgmoebvvifu-') === 0 || k === 'supabase.auth.token')) {
        keysToRemove.push(k);
      }
    }
    for (var j = 0; j < keysToRemove.length; j++) {
      window.localStorage.removeItem(keysToRemove[j]);
    }
  } catch (e) {
    // ignore storage access issues
  }

  var SUPABASE_URL = 'https://zfnbyxntyxgmoebvvifu.supabase.co';
  var SUPABASE_PUBLISHABLE_KEY = 'sb_publishable_ZJC-JNxuIha9NsSLhw5IGA_Vo_2_td9';

  // Use PKCE + tab-scoped sessionStorage so tokens are never persisted in shared origin localStorage
  var client = window.supabase.createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, {
    auth: {
      flowType: 'pkce',
      storage: window.sessionStorage,
      detectSessionInUrl: true,
      persistSession: true,
      autoRefreshToken: false,
    },
  });

  function scrubAuthUrl() {
    if (window.location.search || window.location.hash) {
      try {
        window.history.replaceState({}, document.title, window.location.pathname);
      } catch (e) {
        // ignore
      }
    }
  }

  async function renderSession() {
    var res = await client.auth.getSession();
    var session = res && res.data ? res.data.session : null;
    if (session && session.user) {
      scrubAuthUrl();
      if (signedOutView) signedOutView.style.display = 'none';
      if (signedInView) signedInView.style.display = 'block';
      if (userInfo) {
        userInfo.textContent = msg.signedInAs + (session.user.email || session.user.id);
      }
    } else {
      if (signedOutView) signedOutView.style.display = 'block';
      if (signedInView) signedInView.style.display = 'none';
    }
  }

  if (btnLogin) {
    btnLogin.addEventListener('click', async function () {
      setStatus(msg.redirecting, false);
      var res = await client.auth.signInWithOAuth({
        provider: 'google',
        options: { redirectTo: window.location.origin + window.location.pathname },
      });
      if (res && res.error) {
        setStatus(msg.loginFailed, true);
      }
    });
  }

  if (btnLogout) {
    btnLogout.addEventListener('click', async function () {
      await client.auth.signOut();
      setStatus(msg.signedOut, false);
      await renderSession();
    });
  }

  if (btnDelete) {
    btnDelete.addEventListener('click', async function () {
      if (!window.confirm(msg.confirmDelete)) {
        return;
      }
      btnDelete.disabled = true;
      setStatus(msg.deleting, false);
      var res = await client.rpc('delete_my_account');
      if (res && res.error) {
        btnDelete.disabled = false;
        setStatus(msg.deleteFailed, true);
        return;
      }
      await client.auth.signOut();
      setStatus(msg.deleted, false);
      await renderSession();
    });
  }

  client.auth.onAuthStateChange(function () {
    void renderSession();
  });
  void renderSession();
})();
