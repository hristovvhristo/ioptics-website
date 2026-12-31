/* Вход за раздел „За професионалисти“. Акаунтите са същите като в Кабинета (Firebase проект ioptics-kabinet),
   затова един вход важи и за двете места.
   Страницата трябва да има <main id="auth"> и <div id="app" hidden>.
   Защитата е „мека“, както в Кабинета: без вход съдържанието не се показва, но файловете са публични. */
(function () {
  'use strict';
  var $ = function (id) { return document.getElementById(id); };
  var cfg = window.KABINET_FIREBASE || {};
  var local = /^(localhost|127\.0\.0\.1)$/.test(location.hostname);

  $('auth').innerHTML =
    '<div class="abox"><a href="/"><img src="/images/logo.png" alt="i.Optics"></a>' +
    '<div id="a-offline" hidden><h1>Няма връзка</h1><p>Не успяхме да се свържем със сървъра за вход. Проверете интернет връзката и опитайте отново.</p>' +
      '<button class="btn primary" type="button" id="a-retry">Опитай отново</button></div>' +
    '<div id="a-forms" hidden><h1>За професионалисти</h1><p>Инструменти за оптики, оптометристи и офталмолози. Ако имате акаунт за Кабинета, влезте с него.</p>' +
      '<div class="tabs"><button type="button" data-tab="login">Вход</button><button type="button" data-tab="register">Регистрация</button></div>' +
      '<div id="a-msg" class="msg" role="status" hidden></div>' +
      '<form id="f-login"><label>Имейл<input type="email" name="email" autocomplete="email" required></label>' +
        '<label>Парола<input type="password" name="password" autocomplete="current-password" required></label>' +
        '<button class="btn primary" type="submit">Вход</button><button class="linkbtn" type="button" id="a-forgot">Забравена парола</button></form>' +
      '<form id="f-register" hidden><label>Име и фамилия<input type="text" name="name" autocomplete="name" required></label>' +
        '<label>Оптика / практика<input type="text" name="practice" autocomplete="organization" required></label>' +
        '<label>Имейл<input type="email" name="email" autocomplete="email" required></label>' +
        '<label>Парола <small>(поне 8 знака)</small><input type="password" name="password" autocomplete="new-password" minlength="8" required></label>' +
        '<label class="check"><input type="checkbox" name="agree" required><span>Работя в оптика или съм оптометрист или офталмолог. Разбирам, че инструментите са помощни и не заместват професионалната преценка.</span></label>' +
        '<p>Как пазим данните ви: <a href="/politika-poveritelnost">Поверителност</a>.</p>' +
        '<button class="btn primary" type="submit">Създай акаунт</button></form></div>' +
    '<div id="a-verify" hidden><h1>Потвърдете имейла си</h1><p>Изпратихме линк на <b id="a-vmail"></b>. Отворете го и натиснете „Потвърдих“. Проверете и папката за спам.</p>' +
      '<div id="a-vmsg" class="msg" role="status" hidden></div><button class="btn primary" type="button" id="a-verified">Потвърдих</button>' +
      '<button class="btn" type="button" id="a-resend">Изпрати отново</button><button class="linkbtn" type="button" id="a-out">Изход</button></div>' +
    '<button class="btn" type="button" id="a-demo" hidden>Демо без вход (само локално)</button>' +
    '<a class="back" href="/">← Към сайта</a></div>';

  function show(id) { // 'app' или една от частите на входа
    $('app').hidden = id !== 'app'; $('auth').hidden = id === 'app';
    ['a-offline', 'a-forms', 'a-verify'].forEach(function (i) { $(i).hidden = i !== id; });
  }
  function enter(name) {
    document.querySelectorAll('[data-user]').forEach(function (e) { e.textContent = name; });
    show('app');
  }
  if (local) { $('a-demo').hidden = false; $('a-demo').onclick = function () { enter('Демо'); }; }

  if (!cfg.apiKey || typeof firebase === 'undefined') { // библиотеката за вход не се зареди – най-често няма интернет
    show('a-offline'); $('a-retry').onclick = function () { location.reload(); };
    return;
  }

  firebase.initializeApp(cfg);
  var auth = firebase.auth(), db = firebase.firestore();
  auth.languageCode = 'bg';
  var ERR = {
    'auth/invalid-email': 'Невалиден имейл адрес.',
    'auth/user-not-found': 'Грешен имейл или парола.',
    'auth/wrong-password': 'Грешен имейл или парола.',
    'auth/invalid-credential': 'Грешен имейл или парола.',
    'auth/invalid-login-credentials': 'Грешен имейл или парола.',
    'auth/user-disabled': 'Този акаунт е спрян. Свържете се с i.Optics.',
    'auth/email-already-in-use': 'Вече има акаунт с този имейл. Влезте или възстановете паролата.',
    'auth/weak-password': 'Паролата е твърде слаба – поне 8 знака.',
    'auth/too-many-requests': 'Твърде много опити. Опитайте след малко.',
    'auth/network-request-failed': 'Няма връзка с интернет.'
  };
  function msg(el, text, kind) { el.textContent = text; el.className = 'msg ' + (kind || ''); el.hidden = !text; }
  function failIn(el) { return function (e) { msg(el, ERR[e && e.code] || 'Нещо се обърка. Опитайте отново.'); }; }
  var fail = failIn($('a-msg')), vfail = failIn($('a-vmsg'));

  function tab(t) {
    document.querySelectorAll('[data-tab]').forEach(function (b) { b.setAttribute('aria-pressed', String(b.dataset.tab === t)); });
    $('f-login').hidden = t !== 'login'; $('f-register').hidden = t !== 'register'; msg($('a-msg'), '');
  }
  document.querySelectorAll('[data-tab]').forEach(function (b) { b.onclick = function () { tab(b.dataset.tab); }; });

  $('f-login').onsubmit = function (e) {
    e.preventDefault(); var f = e.target.elements;
    auth.signInWithEmailAndPassword(f.email.value.trim(), f.password.value).catch(fail);
  };
  $('a-forgot').onclick = function () {
    var em = $('f-login').elements.email.value.trim();
    if (!em) { msg($('a-msg'), 'Въведете имейла си и натиснете отново „Забравена парола“.', 'info'); return; }
    auth.sendPasswordResetEmail(em).then(function () { msg($('a-msg'), 'Ако има акаунт с ' + em + ', изпратихме линк за нова парола.', 'info'); }).catch(fail);
  };
  $('f-register').onsubmit = function (e) {
    e.preventDefault(); var f = e.target.elements, name = f.name.value.trim(), practice = f.practice.value.trim();
    auth.createUserWithEmailAndPassword(f.email.value.trim(), f.password.value).then(function (c) {
      return c.user.updateProfile({ displayName: name }).then(function () {
        return db.collection('users').doc(c.user.uid).set({
          name: name, practice: practice, email: c.user.email,
          createdAt: firebase.firestore.FieldValue.serverTimestamp()
        }, { merge: true });
      }).then(function () { return c.user.sendEmailVerification(); });
    }).catch(function (e) { (auth.currentUser ? vfail : fail)(e); });
  };
  $('a-verified').onclick = function () {
    var u = auth.currentUser; if (!u) return;
    u.reload().then(function () {
      if (auth.currentUser.emailVerified) return auth.currentUser.getIdToken(true).then(function () { enter(auth.currentUser.displayName || auth.currentUser.email); });
      msg($('a-vmsg'), 'Имейлът още не е потвърден. Отворете линка от писмото.');
    }).catch(vfail);
  };
  $('a-resend').onclick = function () {
    var u = auth.currentUser; if (!u) return;
    u.sendEmailVerification().then(function () { msg($('a-vmsg'), 'Изпратихме нов линк.', 'info'); }).catch(vfail);
  };
  function out() { auth.signOut(); }
  $('a-out').onclick = out;
  document.querySelectorAll('[data-logout]').forEach(function (b) { b.onclick = out; });

  auth.onAuthStateChanged(function (u) {
    if (!u) { tab('login'); show('a-forms'); return; }
    if (!u.emailVerified) { $('a-vmail').textContent = u.email; msg($('a-vmsg'), ''); show('a-verify'); return; }
    enter(u.displayName || u.email);
  });
})();
