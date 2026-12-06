// MediaClip dashboard: sign in with Neon Auth, connect YouTube, import or upload a video, watch progress, download clips.
import { createAuthClient } from '@neon/neon-js/auth';

const AUTH_URL = 'https://ep-empty-forest-bej2vjja.neonauth.c-9.us-east-2.aws.neon.tech/neondb/auth';
const API = 'https://br-aged-haze-be0f5xb7-api.compute.c-9.us-east-2.aws.neon.tech';
const auth = createAuthClient(AUTH_URL);

const $ = (sel, root = document) => root.querySelector(sel);
const app = $('#app');

// ---------- Small DOM helper: builds elements with text only, never raw HTML from data ----------
function h(tag, props = {}, ...children) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props || {})) {
    if (v == null || v === false) continue;
    if (k === 'class') el.className = v;
    else if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (k === 'value') el.value = v;
    else el.setAttribute(k, v === true ? '' : v);
  }
  for (const c of children.flat()) if (c != null && c !== false) el.append(c instanceof Node ? c : String(c));
  return el;
}
const mount = (...nodes) => { app.replaceChildren(...nodes.filter(Boolean)); window.scrollTo(0, 0); };

function toast(msg, kind = 'info') {
  const t = h('div', { class: `toast ${kind}`, role: 'status' }, msg);
  document.body.append(t);
  setTimeout(() => t.remove(), 5000);
}

// ---------- API ----------
async function token() {
  const { data } = await auth.getSession();
  return data?.session?.token ?? null;
}

async function api(path, { method = 'GET', body } = {}) {
  const t = await token();
  if (!t) { showAuth(); throw new Error('Please sign in again'); }
  const res = await fetch(API + path, {
    method,
    headers: { Authorization: `Bearer ${t}`, ...(body ? { 'Content-Type': 'application/json' } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = await res.json().catch(() => ({}));
  if (res.status === 401) { showAuth(); throw new Error('Please sign in again'); }
  if (!res.ok) throw new Error(data.error || `Something went wrong (${res.status})`);
  return data;
}

function errText(e) {
  return e?.message || e?.error?.message || 'Something went wrong';
}

// ---------- Auth screens ----------
function authShell(title, sub, ...body) {
  return h('main', { class: 'auth' },
    h('div', { class: 'brand big' }, logo(), 'MediaClip'),
    h('div', { class: 'card authcard' },
      h('h1', {}, title),
      sub ? h('p', { class: 'muted' }, sub) : null,
      ...body));
}

function field(label, attrs) {
  const input = h('input', attrs);
  return { wrap: h('label', { class: 'field' }, h('span', {}, label), input), input };
}

function busy(btn, on, text) {
  btn.disabled = on;
  if (text) btn.textContent = text;
}

function showAuth(mode = 'signin', email = '') {
  stopPolling();
  if (mode === 'signin') {
    const em = field('Email', { type: 'email', autocomplete: 'email', required: true, value: email });
    const pw = field('Password', { type: 'password', autocomplete: 'current-password', required: true });
    const btn = h('button', { class: 'primary', type: 'submit' }, 'Sign in');
    const form = h('form', { onsubmit: async (e) => {
      e.preventDefault(); busy(btn, true, 'Signing in…');
      try {
        await auth.signIn.email({ email: em.input.value.trim(), password: pw.input.value });
        showDashboard();
      } catch (err) {
        const m = errText(err);
        if (/verif/i.test(m)) {
          await auth.emailOtp.sendVerificationOtp({ email: em.input.value.trim(), type: 'email-verification' }).catch(() => {});
          toast('Please confirm your email first. We sent you a new code.');
          showAuth('verify', em.input.value.trim());
        } else { toast(/invalid|credential|password/i.test(m) ? 'Wrong email or password' : m, 'error'); busy(btn, false, 'Sign in'); }
      }
    } }, em.wrap, pw.wrap, btn);
    mount(authShell('Welcome back', 'Turn long videos into vertical clips.', form,
      h('div', { class: 'links' },
        h('button', { class: 'link', type: 'button', onclick: () => showAuth('signup', em.input.value) }, 'Create an account'),
        h('button', { class: 'link', type: 'button', onclick: () => showAuth('forgot', em.input.value) }, 'Forgot password?'))));
    (email ? pw : em).input.focus();
  }

  if (mode === 'signup') {
    const nm = field('Name', { type: 'text', autocomplete: 'name', required: true });
    const em = field('Email', { type: 'email', autocomplete: 'email', required: true, value: email });
    const pw = field('Password (8 or more characters)', { type: 'password', autocomplete: 'new-password', minlength: '8', required: true });
    const btn = h('button', { class: 'primary', type: 'submit' }, 'Create account');
    const form = h('form', { onsubmit: async (e) => {
      e.preventDefault(); busy(btn, true, 'Creating…');
      try {
        await auth.signUp.email({ name: nm.input.value.trim(), email: em.input.value.trim(), password: pw.input.value });
        toast('Check your email for a 6 digit code.');
        showAuth('verify', em.input.value.trim());
      } catch (err) { toast(errText(err), 'error'); busy(btn, false, 'Create account'); }
    } }, nm.wrap, em.wrap, pw.wrap, btn);
    mount(authShell('Create your account', null, form,
      h('div', { class: 'links' }, h('button', { class: 'link', type: 'button', onclick: () => showAuth('signin', em.input.value) }, 'I already have an account'))));
    nm.input.focus();
  }

  if (mode === 'verify') {
    const code = field('6 digit code', { type: 'text', inputmode: 'numeric', autocomplete: 'one-time-code', maxlength: '6', required: true });
    const btn = h('button', { class: 'primary', type: 'submit' }, 'Confirm email');
    const form = h('form', { onsubmit: async (e) => {
      e.preventDefault(); busy(btn, true, 'Checking…');
      try {
        await auth.emailOtp.verifyEmail({ email, otp: code.input.value.trim() });
        const s = await auth.getSession().catch(() => null);
        if (s?.data?.session) showDashboard();
        else { toast('Email confirmed. Please sign in.'); showAuth('signin', email); }
      } catch (err) { toast(errText(err) || 'That code did not work', 'error'); busy(btn, false, 'Confirm email'); }
    } }, code.wrap, btn);
    mount(authShell('Check your email', `We sent a code to ${email}.`, form,
      h('div', { class: 'links' },
        h('button', { class: 'link', type: 'button', onclick: async () => {
          try { await auth.emailOtp.sendVerificationOtp({ email, type: 'email-verification' }); toast('New code sent.'); } catch (err) { toast(errText(err), 'error'); }
        } }, 'Send a new code'),
        h('button', { class: 'link', type: 'button', onclick: () => showAuth('signin', email) }, 'Back to sign in'))));
    code.input.focus();
  }

  if (mode === 'forgot') {
    const em = field('Email', { type: 'email', autocomplete: 'email', required: true, value: email });
    const btn = h('button', { class: 'primary', type: 'submit' }, 'Send reset code');
    const form = h('form', { onsubmit: async (e) => {
      e.preventDefault(); busy(btn, true, 'Sending…');
      try {
        await auth.emailOtp.sendVerificationOtp({ email: em.input.value.trim(), type: 'forget-password' });
        showAuth('reset', em.input.value.trim());
      } catch (err) { toast(errText(err), 'error'); busy(btn, false, 'Send reset code'); }
    } }, em.wrap, btn);
    mount(authShell('Reset your password', 'We will email you a code.', form,
      h('div', { class: 'links' }, h('button', { class: 'link', type: 'button', onclick: () => showAuth('signin', em.input.value) }, 'Back to sign in'))));
    em.input.focus();
  }

  if (mode === 'reset') {
    const code = field('6 digit code', { type: 'text', inputmode: 'numeric', autocomplete: 'one-time-code', maxlength: '6', required: true });
    const pw = field('New password', { type: 'password', autocomplete: 'new-password', minlength: '8', required: true });
    const btn = h('button', { class: 'primary', type: 'submit' }, 'Set new password');
    const form = h('form', { onsubmit: async (e) => {
      e.preventDefault(); busy(btn, true, 'Saving…');
      try {
        await auth.emailOtp.resetPassword({ email, otp: code.input.value.trim(), password: pw.input.value });
        toast('Password changed. Please sign in.');
        showAuth('signin', email);
      } catch (err) { toast(errText(err), 'error'); busy(btn, false, 'Set new password'); }
    } }, code.wrap, pw.wrap, btn);
    mount(authShell('Choose a new password', `Enter the code we sent to ${email}.`, form));
    code.input.focus();
  }
}

// ---------- Dashboard ----------
let user = null;
let pollTimer = null;
const stopPolling = () => { clearTimeout(pollTimer); pollTimer = null; };

function logo() {
  return h('span', { class: 'logo', 'aria-hidden': 'true' }, '▶');
}

function topbar() {
  return h('header', { class: 'top' },
    h('button', { class: 'brand', onclick: () => showDashboard() }, logo(), 'MediaClip'),
    h('div', { class: 'who' },
      h('span', { class: 'muted' }, user?.email ?? ''),
      h('button', { class: 'ghost', onclick: async () => { await auth.signOut().catch(() => {}); user = null; showAuth(); } }, 'Sign out')));
}

// Left menu: Shorts and Audience. On phones it becomes a row of tabs above the page.
function layout(active, main) {
  const item = (key, icon, label, go) => h('button', {
    class: `navitem${active === key ? ' active' : ''}`, 'aria-current': active === key ? 'page' : null, onclick: go,
  }, h('span', { class: 'navicon', 'aria-hidden': 'true' }, icon), label);
  return h('div', { class: 'layout' },
    h('nav', { class: 'side', 'aria-label': 'Main menu' },
      item('shorts', '▶', 'Shorts', () => showDashboard()),
      item('audience', '◎', 'Audience', () => showAudience())),
    main);
}

const STATUS = {
  created: 'New', processing: 'Working', ready: 'Clips ready', failed: 'Failed', no_clips: 'No clips found',
  queued: 'Waiting', running: 'Working', completed: 'Done', pending_upload: 'Uploading', uploaded: 'Uploaded', processed: 'Done',
};
const pill = (s) => h('span', { class: `pill ${s}` }, STATUS[s] ?? s);

async function showDashboard() {
  stopPolling();
  const s = await auth.getSession().catch(() => null);
  if (!s?.data?.session) return showAuth();
  user = s.data.user;

  const channelsBox = h('div', { class: 'channels' }, h('span', { class: 'muted' }, 'Loading…'));
  const list = h('div', { class: 'projects' }, h('p', { class: 'muted' }, 'Loading your projects…'));

  // New clip form: YouTube link or file upload.
  const url = h('input', { type: 'url', placeholder: 'Paste a YouTube link, like https://youtu.be/…', 'aria-label': 'YouTube link' });
  const file = h('input', { type: 'file', accept: 'video/mp4,video/quicktime,video/webm,video/x-matroska', 'aria-label': 'Video file', class: 'hidden' });
  const fileLabel = h('span', { class: 'muted' }, 'or');
  const pickBtn = h('button', { class: 'ghost', type: 'button', onclick: () => file.click() }, 'Upload a video file');
  const progress = h('div', { class: 'progress hidden' }, h('div', { class: 'bar' }));
  const go = h('button', { class: 'primary', type: 'submit' }, 'Make clips');
  file.addEventListener('change', () => {
    if (file.files[0]) { url.value = ''; pickBtn.textContent = `File: ${file.files[0].name}`; }
  });

  const form = h('form', { class: 'card create', onsubmit: async (e) => {
    e.preventDefault();
    const f = file.files[0];
    const link = url.value.trim();
    if (!f && !link) return toast('Paste a YouTube link or choose a file', 'error');
    busy(go, true, 'Starting…');
    try {
      const title = f ? f.name.replace(/\.[^.]+$/, '') : 'YouTube video';
      const project = await api('/projects', { method: 'POST', body: { title: title.slice(0, 200) || 'Video' } });
      if (link) {
        const r = await api(`/projects/${project.id}/youtube`, { method: 'POST', body: { url: link } });
        await api(`/projects/${project.id}`, { method: 'PATCH', body: { title: (r.video.original_filename || 'YouTube video').slice(0, 250) } }).catch(() => {});
      } else {
        await uploadFile(project.id, f, (pct) => {
          progress.classList.remove('hidden');
          $('.bar', progress).style.width = `${pct}%`;
          go.textContent = `Uploading ${pct}%`;
        });
      }
      toast('Started. Clips usually take a few minutes.', 'success');
      showProject(project.id);
    } catch (err) {
      toast(errText(err), 'error');
      busy(go, false, 'Make clips');
      progress.classList.add('hidden');
    }
  } },
    h('h2', {}, 'Make new clips'),
    h('p', { class: 'muted' }, 'We find the best moments and turn them into vertical clips with captions.'),
    h('div', { class: 'row' }, url),
    h('div', { class: 'row center' }, fileLabel, pickBtn, file),
    progress,
    go);

  mount(topbar(), layout('shorts', h('main', { class: 'wrap' },
    h('section', { class: 'hero' },
      h('p', { class: 'eyebrow' }, 'Your clip studio'),
      h('h1', {}, 'Turn long videos into ', h('span', {}, 'Shorts'), '.')),
    h('div', { class: 'grid' },
      form,
      h('aside', { class: 'card' },
        h('h2', {}, 'YouTube'),
        h('p', { class: 'muted' }, 'Connect your channel to import your own videos by link.'),
        channelsBox)),
    h('section', { class: 'section' }, h('h2', {}, 'Your projects'), list))));

  loadChannels(channelsBox);
  loadProjects(list);
  if (new URLSearchParams(location.search).get('youtube') === 'connected') {
    toast('YouTube connected.', 'success');
    history.replaceState(null, '', location.pathname);
  }
}

async function loadChannels(box) {
  try {
    const { channels } = await api('/youtube/channels');
    const connect = h('button', { class: 'ghost', onclick: async () => {
      try {
        const { url } = await api('/youtube/connect', { method: 'POST', body: { returnTo: location.origin + location.pathname } });
        location.href = url;
      } catch (err) { toast(errText(err), 'error'); }
    } }, channels.length ? 'Connect another channel' : 'Connect YouTube');
    box.replaceChildren(
      ...channels.map((c) => h('div', { class: 'channel' },
        c.thumbnail_url ? h('img', { src: c.thumbnail_url, alt: '', width: '32', height: '32', referrerpolicy: 'no-referrer' }) : null,
        h('span', {}, c.title || c.channel_id))),
      connect);
  } catch (err) { box.replaceChildren(h('span', { class: 'muted' }, errText(err))); }
}

async function loadProjects(list) {
  try {
    const { projects } = await api('/projects');
    if (!projects.length) return list.replaceChildren(h('p', { class: 'muted' }, 'No projects yet. Paste a link above to get started.'));
    list.replaceChildren(...projects.map((p) => h('button', { class: 'project', onclick: () => showProject(p.id) },
      h('div', {}, h('strong', {}, p.title), h('small', { class: 'muted' }, new Date(p.created_at).toLocaleString(), ` · ${p.clip_count} clip${p.clip_count === 1 ? '' : 's'}`)),
      pill(p.status))));
  } catch (err) { list.replaceChildren(h('p', { class: 'muted' }, errText(err))); }
}

// Direct upload to private storage with a short-lived link, then tell the API it finished.
async function uploadFile(projectId, f, onProgress) {
  const contentType = f.type || 'video/mp4';
  const { video, upload } = await api(`/projects/${projectId}/uploads`, {
    method: 'POST', body: { filename: f.name, contentType, sizeBytes: f.size },
  });
  await new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open('PUT', upload.url);
    for (const [k, v] of Object.entries(upload.headers)) xhr.setRequestHeader(k, v);
    xhr.upload.onprogress = (e) => { if (e.lengthComputable) onProgress(Math.round((e.loaded / e.total) * 100)); };
    xhr.onload = () => (xhr.status >= 200 && xhr.status < 300 ? resolve() : reject(new Error(`Upload failed (${xhr.status})`)));
    xhr.onerror = () => reject(new Error('Upload failed. Check your connection and try again.'));
    xhr.send(f);
  });
  await api(`/videos/${video.id}/complete`, { method: 'POST' });
}

// ---------- Project page ----------
async function showProject(id) {
  stopPolling();
  const body = h('div', {}, h('p', { class: 'muted' }, 'Loading…'));
  mount(topbar(), layout('shorts', h('main', { class: 'wrap' },
    h('button', { class: 'link back', onclick: () => showDashboard() }, '← All projects'),
    body)));

  const render = async () => {
    let p;
    try { p = await api(`/projects/${id}`); } catch (err) { body.replaceChildren(h('p', { class: 'muted' }, errText(err))); return; }
    const job = p.jobs[0];
    const working = job && (job.status === 'queued' || job.status === 'running');
    const video = p.videos[0];

    const head = h('div', { class: 'phead' },
      h('div', {}, h('h1', {}, p.title), video?.source_url ? h('a', { class: 'link', href: video.source_url, target: '_blank', rel: 'noopener' }, 'Open on YouTube') : null),
      pill(p.status));

    let statusCard = null;
    if (working) {
      const pct = job.status === 'queued' ? 0 : job.progress;
      statusCard = h('div', { class: 'card status' },
        h('strong', {}, job.status === 'queued' ? 'Waiting for the video worker' : (job.detail || stepName(job.progress))),
        h('div', { class: 'progress' }, h('div', { class: 'bar', style: `width:${Math.max(3, pct)}%` })),
        h('small', { class: 'muted' }, job.status === 'queued'
          ? 'It starts as soon as a worker is free. Keep the MediaClip Worker window open on your PC for YouTube links.'
          : `${pct}% done. Updated ${ago(job.updated_at)}. You can leave this page; we keep working.`));
    } else if (job?.status === 'failed') {
      statusCard = h('div', { class: 'card status error' }, h('strong', {}, 'This video could not be processed'), h('p', {}, job.error || 'Unknown error'));
    } else if (job?.status === 'queued' && job.error) {
      statusCard = h('div', { class: 'card status' }, h('strong', {}, 'Retrying'), h('p', { class: 'muted' }, job.error));
    }

    const clips = p.clips.length
      ? h('div', { class: 'clips' }, ...p.clips.map((c) => clipCard(c)))
      : (!working && job?.status === 'completed' ? h('p', { class: 'muted' }, 'No strong moments were found in this video.') : null);

    body.replaceChildren(...[head, statusCard, clips].filter(Boolean));
    if (working || (job?.status === 'queued')) pollTimer = setTimeout(render, 5000);
  };
  render();
}

function ago(iso) {
  const s = Math.max(0, Math.round((Date.now() - new Date(iso).getTime()) / 1000));
  if (s < 60) return 'just now';
  const m = Math.round(s / 60);
  return m < 60 ? `${m} min ago` : `${Math.round(m / 60)} hr ago`;
}

function stepName(pct) {
  if (pct < 12) return 'Getting the video';
  if (pct < 52) return 'Listening and writing the transcript';
  if (pct < 58) return 'Picking the best moments';
  return 'Cutting clips and adding captions';
}

function fmt(sec) {
  const s = Math.max(0, Math.round(sec));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

function clipCard(c) {
  const media = h('div', { class: 'media' },
    c.thumbnail_url ? h('img', { src: c.thumbnail_url, alt: '', loading: 'lazy' }) : h('div', { class: 'ph' }),
    h('span', { class: 'play' }, '▶'));
  const card = h('article', { class: 'clip' }, media,
    h('div', { class: 'cbody' },
      h('div', { class: 'ctop' }, h('strong', {}, c.title || 'Clip'), c.score != null ? h('span', { class: 'score', title: 'How likely it is to do well' }, String(c.score)) : null),
      c.description ? h('p', { class: 'muted' }, c.description) : null,
      h('small', { class: 'muted' }, `${fmt(c.start_seconds)} to ${fmt(c.end_seconds)} · ${fmt(c.end_seconds - c.start_seconds)} long`),
      h('div', { class: 'cactions' },
        h('button', { class: 'ghost', onclick: () => preview(c, media) }, 'Preview'),
        h('button', { class: 'primary small', onclick: () => download(c) }, 'Download'))));
  media.addEventListener('click', () => preview(c, media));
  return card;
}

async function preview(c, media) {
  try {
    const { url } = await api(`/clips/${c.id}/download`);
    media.replaceChildren(h('video', { src: url, controls: true, autoplay: true, playsinline: true }));
  } catch (err) { toast(errText(err), 'error'); }
}

async function download(c) {
  try {
    // The link tells the browser to save the file, so no page change happens.
    const { downloadUrl, url } = await api(`/clips/${c.id}/download`);
    const a = h('a', { href: downloadUrl || url, rel: 'noopener' });
    document.body.append(a); a.click(); a.remove();
  } catch (err) { toast(errText(err), 'error'); }
}

// ---------- Audience: company → product → customer avatar ----------
const AUDIENCE_STEPS = ['Company', 'Product', 'Customer avatar', 'Where they hang out'];

function stepper(current) {
  return h('ol', { class: 'stepper', 'aria-label': 'Steps' },
    AUDIENCE_STEPS.map((label, i) => {
      const n = i + 1;
      const state = n < current ? 'done' : n === current ? 'now' : 'next';
      return h('li', { class: state, 'aria-current': n === current ? 'step' : null },
        h('span', { class: 'dot' }, n < current ? '✓' : String(n)), h('span', { class: 'slabel' }, label));
    }));
}

function textArea(label, attrs, hint) {
  const input = h('textarea', { rows: '3', ...attrs });
  return { wrap: h('label', { class: 'field' }, h('span', {}, label), hint ? h('small', { class: 'muted hint' }, hint) : null, input), input };
}

async function showAudience() {
  stopPolling();
  const s = await auth.getSession().catch(() => null);
  if (!s?.data?.session) return showAuth();
  user = s.data.user;
  const list = h('div', { class: 'projects' }, h('p', { class: 'muted' }, 'Loading…'));
  mount(topbar(), layout('audience', h('main', { class: 'wrap' },
    h('section', { class: 'hero' },
      h('p', { class: 'eyebrow' }, 'Audience finder'),
      h('h1', {}, 'Find the people who will ', h('span', {}, 'buy'), '.'),
      h('p', { class: 'muted lead' }, 'Tell us about your company and your product. We build a clear picture of your ideal customer, then help you find where they spend time.')),
    h('div', { class: 'card start' },
      h('div', {}, h('h2', {}, 'Start with a product'), h('p', { class: 'muted' }, 'Two short steps. About 2 minutes.')),
      h('button', { class: 'primary small', onclick: () => audienceWizard() }, 'Start')),
    h('section', { class: 'section' }, h('h2', {}, 'Your customer avatars'), list))));
  try {
    const { audiences } = await api('/audiences');
    if (!audiences.length) return list.replaceChildren(h('p', { class: 'muted' }, 'No avatars yet. Click Start to make your first one.'));
    list.replaceChildren(...audiences.map((a) => h('button', { class: 'project', onclick: () => showAvatar(a.id) },
      h('div', {}, h('strong', {}, a.product_name),
        h('small', { class: 'muted' }, `${a.company_name} · ${a.avatar_name ? `Avatar: ${a.avatar_name}` : 'No avatar yet'}`)),
      h('span', { class: 'pill ready' }, 'View'))));
  } catch (err) { list.replaceChildren(h('p', { class: 'muted' }, errText(err))); }
}

// Two question steps, then the avatar is made. `existing` is set when changing the answers of a saved avatar.
function audienceWizard(existing) {
  stopPolling();
  const data = structuredClone(existing?.inputs ?? { company: {}, product: {} });
  let step = 1;

  const render = () => {
    if (step === 1) {
      const name = field('Company name', { type: 'text', required: true, maxlength: '120', value: data.company.name ?? '', placeholder: 'Peremis' });
      const site = field('Website (optional)', { type: 'text', maxlength: '200', value: data.company.website ?? '', placeholder: 'peremis.com' });
      const what = textArea('What does your company do?', { required: true, maxlength: '1500', placeholder: 'We sell natural supplements online for busy families.' });
      what.input.value = data.company.description ?? '';
      const market = field('Where do you sell? (optional)', { type: 'text', maxlength: '200', value: data.company.market ?? '', placeholder: 'United States, online' });
      const form = h('form', { class: 'card wizard', onsubmit: (e) => {
        e.preventDefault();
        data.company = { name: name.input.value.trim(), website: site.input.value.trim(), description: what.input.value.trim(), market: market.input.value.trim() };
        step = 2; render();
      } },
        h('h2', {}, 'Tell us about your company'),
        name.wrap, site.wrap, what.wrap, market.wrap,
        h('div', { class: 'wactions' },
          h('button', { class: 'ghost', type: 'button', onclick: () => (existing ? showAvatar(existing.id) : showAudience()) }, 'Cancel'),
          h('button', { class: 'primary small', type: 'submit' }, 'Next')));
      page(form);
      name.input.focus();
    }

    if (step === 2) {
      const pname = field('Product name', { type: 'text', required: true, maxlength: '120', value: data.product.name ?? '', placeholder: 'Sea Moss Gel' });
      const what = textArea('What does it do for the customer?', { required: true, maxlength: '2000', placeholder: 'Daily minerals that help with energy and immunity.' });
      what.input.value = data.product.description ?? '';
      const price = field('Price (optional)', { type: 'text', maxlength: '80', value: data.product.price ?? '', placeholder: '$39' });
      const who = textArea('Who buys it today? (optional)', { maxlength: '1500', placeholder: 'Mostly moms in their 30s and 40s who like natural products.' }, 'Skip this if you are not sure. We will figure it out.');
      who.input.value = data.product.customers ?? '';
      const diff = textArea('What makes it different? (optional)', { maxlength: '1500', placeholder: 'Wildcrafted, no fillers, made in small batches.' });
      diff.input.value = data.product.different ?? '';
      const go = h('button', { class: 'primary small', type: 'submit' }, existing ? 'Make a new avatar' : 'Create my avatar');
      const save = () => { data.product = { name: pname.input.value.trim(), description: what.input.value.trim(), price: price.input.value.trim(), customers: who.input.value.trim(), different: diff.input.value.trim() }; };
      const form = h('form', { class: 'card wizard', onsubmit: async (e) => {
        e.preventDefault(); save();
        step = 3; render();
        try {
          const a = existing
            ? await api(`/audiences/${existing.id}/avatar`, { method: 'POST', body: data })
            : await api('/audiences', { method: 'POST', body: data });
          showAvatar(a.id, a);
        } catch (err) { toast(errText(err), 'error'); step = 2; render(); }
      } },
        h('h2', {}, 'Tell us about your product'),
        pname.wrap, what.wrap, price.wrap, who.wrap, diff.wrap,
        h('div', { class: 'wactions' },
          h('button', { class: 'ghost', type: 'button', onclick: () => { save(); step = 1; render(); } }, 'Back'),
          go));
      page(form);
      pname.input.focus();
    }

    if (step === 3) {
      page(h('div', { class: 'card wizard thinking', role: 'status' },
        h('div', { class: 'spinner', 'aria-hidden': 'true' }),
        h('h2', {}, 'Building your customer avatar'),
        h('p', { class: 'muted' }, `We are studying ${data.product.name} and the people most likely to buy it. This takes about 20 seconds.`)));
    }
  };

  const page = (content) => mount(topbar(), layout('audience', h('main', { class: 'wrap narrow' },
    h('button', { class: 'link back', onclick: () => (existing ? showAvatar(existing.id) : showAudience()) }, existing ? '← Back to the avatar' : '← All avatars'),
    stepper(step), content)));
  render();
}

// Step 4 on the avatar page: a button to search, then the real communities found.
function placesBox(a) {
  const box = h('section', { class: 'card next', id: 'places' });
  const fmtNum = (n) => (n == null ? '' : n >= 1e6 ? `${(n / 1e6).toFixed(1)}M` : n >= 1e3 ? `${Math.round(n / 1e3)}K` : String(n));
  const ext = (href, label, cls = 'ghost') => h('a', { class: cls, href, target: '_blank', rel: 'noopener noreferrer' }, label);
  const run = async (btn) => {
    busy(btn, true, 'Searching…');
    box.replaceChildren(h('div', { class: 'thinking', role: 'status' }, h('div', { class: 'spinner', 'aria-hidden': 'true' }),
      h('h2', {}, `Finding where ${a.avatar?.name ?? 'they'} hang${a.avatar?.name ? 's' : ''} out`),
      h('p', { class: 'muted' }, 'We search Reddit, YouTube and more, then keep only the places that fit. This takes about 30 seconds.')));
    try { const n = await api(`/audiences/${a.id}/places`, { method: 'POST', body: {} }); a.places = n.places; render(); }
    catch (err) { toast(errText(err), 'error'); render(); }
  };
  const render = () => {
    const p = a.places;
    if (!p) {
      const btn = h('button', { class: 'primary small', onclick: () => run(btn) }, 'Find where they hang out');
      box.className = 'card next';
      box.replaceChildren(
        h('div', {}, h('p', { class: 'eyebrow' }, 'Step 4'), h('h2', {}, 'Find where they hang out'),
          h('p', { class: 'muted' }, 'We look for the Reddit communities, Facebook groups, YouTube channels and hashtags where people like this spend time.')),
        btn);
      return;
    }
    box.className = 'card found';
    const again = h('button', { class: 'ghost', onclick: () => run(again) }, 'Search again');
    const section = (title, sub, ...items) => h('div', { class: 'psec' }, h('h3', {}, title), sub ? h('p', { class: 'muted small' }, sub) : null, ...items);
    box.replaceChildren(
      h('div', { class: 'phead' }, h('div', {}, h('p', { class: 'eyebrow' }, 'Step 4'), h('h2', {}, 'Where they hang out')), again),
      section('Reddit communities', p.reddit.length
          ? (p.reddit_source === 'google' ? 'Found through Google search. Open each one to check it is active, and read the rules before you post.' : 'Real subreddits picked for this customer. Read the rules before you post.')
          : null,
        p.reddit.length
          ? h('div', { class: 'places' }, p.reddit.map((r) => h('div', { class: 'place' },
              h('div', { class: 'ptop' }, h('strong', {}, `r/${r.name}`), r.subscribers >= 0 ? h('span', { class: 'chip' }, `${fmtNum(r.subscribers)} members`) : null),
              h('p', {}, r.why), r.description ? h('p', { class: 'muted small' }, r.description) : null,
              ext(r.url, 'Open on Reddit'))))
          : p.reddit_searches?.length
            ? h('div', {}, h('p', { class: 'muted small' }, 'Reddit did not answer our search, so here are ready made searches to open yourself:'),
                h('div', { class: 'chips' }, p.reddit_searches.map((q) => ext(q.url, q.query, 'chip link'))))
            : h('p', { class: 'muted' }, 'No strong matches found on Reddit.')),
      section('Facebook groups', p.facebook_tips || 'Facebook does not let apps search groups, so these open the search for you.',
        h('div', { class: 'chips' }, p.facebook.map((f) => ext(f.url, f.query, 'chip link')))),
      p.youtube.length ? section('YouTube channels they watch', 'Good for ad placements, collabs and seeing what content works.',
        h('div', { class: 'places' }, p.youtube.map((c) => h('div', { class: 'place' },
          h('div', { class: 'ptop' },
            h('span', { class: 'yt' }, c.thumbnail ? h('img', { src: c.thumbnail, alt: '', width: '28', height: '28', referrerpolicy: 'no-referrer' }) : null, h('strong', {}, c.title)),
            c.subscribers != null ? h('span', { class: 'chip' }, `${fmtNum(c.subscribers)} subs`) : null),
          h('p', {}, c.why), ext(c.url, 'Open on YouTube'))))) : null,
      p.hashtags.length ? section('Hashtags to watch and use', null,
        h('div', { class: 'tags' }, p.hashtags.map((t) => h('div', { class: 'tag' }, h('strong', {}, `#${t.tag}`),
          ext(t.instagram, 'Instagram', 'mini'), ext(t.tiktok, 'TikTok', 'mini'))))) : null,
      p.engagement_tips?.length ? section('How to show up without being spammy', null, h('ul', { class: 'tips' }, p.engagement_tips.map((x) => h('li', {}, x)))) : null);
  };
  render();
  return box;
}

async function showAvatar(id, preloaded) {
  stopPolling();
  const body = h('div', {}, h('p', { class: 'muted' }, 'Loading…'));
  mount(topbar(), layout('audience', h('main', { class: 'wrap narrow' },
    h('button', { class: 'link back', onclick: () => showAudience() }, '← All avatars'),
    stepper(4), body)));
  let a = preloaded;
  if (!a) { try { a = await api(`/audiences/${id}`); } catch (err) { body.replaceChildren(h('p', { class: 'muted' }, errText(err))); return; } }
  const v = a.avatar ?? {};
  const initials = String(v.name ?? '?').split(/\s+/).map((w) => w[0]).join('').slice(0, 2).toUpperCase();
  const list = (title, items) => (items?.length ? h('div', { class: 'acard' }, h('h3', {}, title), h('ul', {}, items.map((x) => h('li', {}, x)))) : null);
  const chips = (title, items) => (items?.length ? h('div', { class: 'acard' }, h('h3', {}, title), h('div', { class: 'chips' }, items.map((x) => h('span', { class: 'chip' }, x)))) : null);
  const fact = (label, value) => (value ? h('div', { class: 'fact' }, h('small', { class: 'muted' }, label), h('strong', {}, value)) : null);

  const again = h('button', { class: 'ghost', onclick: async () => {
    busy(again, true, 'Making a new version…');
    try { const n = await api(`/audiences/${a.id}/avatar`, { method: 'POST', body: {} }); toast('Here is a fresh version.', 'success'); showAvatar(n.id, n); }
    catch (err) { toast(errText(err), 'error'); busy(again, false, 'Make a new version'); }
  } }, 'Make a new version');

  body.replaceChildren(
    h('section', { class: 'card persona' },
      h('div', { class: 'phead' },
        h('div', { class: 'who2' },
          h('div', { class: 'avatar', 'aria-hidden': 'true' }, initials),
          h('div', {}, h('p', { class: 'eyebrow' }, `Ideal customer for ${a.product_name}`), h('h1', {}, v.name), h('p', { class: 'muted' }, v.headline)))),
      h('div', { class: 'facts' },
        fact('Age', v.age_range), fact('Gender', v.gender), fact('Lives in', v.location), fact('Work', v.occupation),
        fact('Income', v.income), fact('Family', v.family), fact('Education', v.education)),
      v.summary ? h('p', { class: 'summary' }, v.summary) : null,
      v.day_in_life ? h('div', { class: 'acard' }, h('h3', {}, 'A day in their life'), h('p', {}, v.day_in_life)) : null),
    h('div', { class: 'agrid' },
      list('What they want', v.goals), list('What hurts', v.pains), list('What they worry about', v.fears),
      list('What makes them buy', v.buying_triggers), list('Why they hold back', v.objections), list('What they care about', v.values)),
    h('div', { class: 'agrid' },
      chips('Words they use', v.words_they_use), chips('Brands they like', v.brands_they_like), chips('What they watch, read and follow', v.media_they_follow)),
    v.platforms?.length ? h('div', { class: 'acard wide' }, h('h3', {}, 'Where they spend time online'),
      h('div', { class: 'places' }, v.platforms.map((p) => h('div', { class: 'place' }, h('strong', {}, p.name), h('p', { class: 'muted' }, p.why))))) : null,
    h('div', { class: 'agrid two' },
      list('Messages that make them stop scrolling', v.message_angles),
      v.best_offer ? h('div', { class: 'acard' }, h('h3', {}, 'Best first offer'), h('p', {}, v.best_offer)) : null),
    placesBox(a),
    h('div', { class: 'wactions' },
      h('button', { class: 'ghost', onclick: () => audienceWizard(a) }, 'Change my answers'),
      again));
}

// ---------- Start ----------
showDashboard().catch(() => showAuth());
