const { initDb } = require('./init-db');
const { pool } = require('./db');
'use strict';

require('dotenv').config();

const express = require('express');
const session = require('express-session');
const bcrypt = require('bcryptjs');
const path = require('path');
const fs = require('fs');
const { PostgresSessionStore } = require('./admin-session-store');

const app = express();
const PORT = Number(process.env.PORT || 3000);

const ADMIN_CREDENTIALS_FILE = '/app/storage/admin-credentials.json';

function getEffectiveAdminHash() {
  try {
    if (fs.existsSync(ADMIN_CREDENTIALS_FILE)) {
      const data = JSON.parse(
        fs.readFileSync(ADMIN_CREDENTIALS_FILE, 'utf8')
      );

      if (
        data &&
        typeof data.passwordHash === 'string' &&
        data.passwordHash.length > 0
      ) {
        return data.passwordHash;
      }
    }
  } catch (err) {
    console.error('ADMIN_CREDENTIALS_READ_ERROR');
  }

  return process.env.ADMIN_PASSWORD_HASH;
}

const HOST =
  process.env.HOST ||
  (process.env.NODE_ENV === 'production'
    ? '0.0.0.0'
    : '127.0.0.1');


const PRICES_FILE = path.join(__dirname, 'data', 'prices.json');
const PUBLIC_PRICES_FILE = path.join(__dirname, 'public', 'prix-produits.js');

if (
  !process.env.ADMIN_USER ||
  !getEffectiveAdminHash() ||
  !process.env.SESSION_SECRET
) {
  console.error('ERREUR : configuration administrateur incomplète.');
  process.exit(1);
}

app.disable('x-powered-by');
// Compress public text assets only; never compress authenticated/session responses.
app.use(require('compression')({
  threshold: 1024,
  filter(req, res) {
    if (!/\.(?:js|css)$/.test(req.path) || req.path.startsWith('/admin/')) return false;
    return require('compression').filter(req, res);
  }
}));

app.use(express.urlencoded({
  extended: false,
  limit: '20kb'
}));

app.use(express.json({
  limit: '100kb'
}));

const IS_PRODUCTION = process.env.NODE_ENV === 'production' || Boolean(process.env.RAILWAY_GIT_COMMIT_SHA);
if (IS_PRODUCTION) app.set('trust proxy', 1);
const adminSessionStore = process.env.DATABASE_URL ? new PostgresSessionStore(pool) : null;
if (IS_PRODUCTION && !adminSessionStore) {
  throw new Error('Production requires PostgreSQL for persistent Admin sessions.');
}
const SESSION_COOKIE_OPTIONS = {
  httpOnly: true,
  sameSite: 'lax',
  secure: IS_PRODUCTION,
  maxAge: 2 * 60 * 60 * 1000
};
const adminSessions = session({
  name: 'ibn_admin_session',
  secret: process.env.SESSION_SECRET,
  resave: false,
  saveUninitialized: false,
  ...(adminSessionStore ? { store: adminSessionStore } : {}),
  cookie: SESSION_COOKIE_OPTIONS
});
app.use((req, res, next) => adminSessions(req, res, error => {
  if (!error) return next();
  console.error('ADMIN_SESSION_STORE_ERROR');
  res.status(503).send('Session temporairement indisponible. Veuillez réessayer.');
}));

function requireAdmin(req, res, next) {
  if (req.session && req.session.isAdmin === true) {
    return next();
  }

  if (req.originalUrl.startsWith('/api/')) {
    return res.status(401).json({
      ok: false,
      error: 'Session administrateur expirée.'
    });
  }

  return res.redirect('/admin/login');
}

function loadPrices() {
  return JSON.parse(
    fs.readFileSync(PRICES_FILE, 'utf8')
  );
}

app.use('/api/admin',(req,res,next)=>{
  res.set('Cache-Control','no-store, private');
  next();
});

function formatPrice(value) {
  return String(value)
    .replace(/\B(?=(\d{3})+(?!\d))/g, ' ') + ' FCFA';
}

function savePrices(prices) {
  const jsonTmp = PRICES_FILE + '.tmp';
  const jsTmp = PUBLIC_PRICES_FILE + '.tmp';

  fs.writeFileSync(
    jsonTmp,
    JSON.stringify(prices, null, 2)
  );

  const publicCode = `(function () {
  const PRIX = ${JSON.stringify(prices, null, 2)};

  window.IBN_PRIX_PRODUITS = PRIX;

  if (Array.isArray(window.IBN_CATALOGUE)) {
    window.IBN_CATALOGUE.forEach(function (produit) {
      const tarif = PRIX[produit.id];
      if (!tarif) return;

      produit.price = tarif.label;
      produit.priceValue = tarif.value;
      produit.currency = "XOF";
      produit.priceNegotiable = tarif.value === null;
    });
  }
})();
`;

  fs.writeFileSync(jsTmp, publicCode);

  fs.renameSync(jsonTmp, PRICES_FILE);
  fs.renameSync(jsTmp, PUBLIC_PRICES_FILE);
}

/* ---------- CONNEXION ADMIN ---------- */

// A fixed destination only: never redirect to an arbitrary caller-supplied URL.
function adminLoginDestination(req) {
  return req.query.section === 'wifi-zones' ? '/admin/wifi-business#recettes' : '/admin';
}

app.get('/admin/login', (req, res) => {
  if (req.session && req.session.isAdmin === true) {
    return res.redirect(adminLoginDestination(req));
  }

  res.sendFile(
    path.join(__dirname, 'admin', 'login.html')
  );
});

app.post('/admin/login', async (req, res) => {
  try {
    const usernameRaw = String(req.body.username || '');
    const passwordRaw = String(req.body.password || '');

    const username = usernameRaw.trim();
    const configuredUser =
      String(process.env.ADMIN_USER || '').trim();

    const validUser =
      username.toLowerCase() === configuredUser.toLowerCase();

    let validPassword = false;

    if (validUser) {
      validPassword = await bcrypt.compare(
        passwordRaw,
        getEffectiveAdminHash()
      );

      if (!validPassword && passwordRaw !== passwordRaw.trim()) {
        validPassword = await bcrypt.compare(
          passwordRaw.trim(),
          getEffectiveAdminHash()
        );
      }
    }

    if (!validUser || !validPassword) {
      console.warn('ADMIN_LOGIN_FAILED', {
        userMatch: validUser,
        usernameLength: usernameRaw.length,
        passwordLength: passwordRaw.length,
        trimmedPasswordLength: passwordRaw.trim().length
      });
    }

    if (!validUser || !validPassword) {
      return res.status(401).send(`
        <meta name="viewport" content="width=device-width,initial-scale=1">
        <div style="font-family:Arial;padding:30px">
          <h2>Identifiants incorrects</h2>
          <a href="/admin/login${req.query.section === 'wifi-zones' ? '?section=wifi-zones' : ''}">Réessayer</a>
        </div>
      `);
    }

    req.session.regenerate(err => {
      if (err) {
        return res.status(500).send('Erreur de session');
      }

      req.session.isAdmin = true;
      req.session.adminActor = configuredUser;

      req.session.save(err => {
        if (err) {
          return res.status(500).send('Erreur de session');
        }

        res.redirect(adminLoginDestination(req));
      });
    });

  } catch (err) {
    console.error(err);
    res.status(500).send('Erreur serveur');
  }
});


app.get('/admin/entry', (req, res) => {
  const goLogin = () => {
    res.clearCookie('ibn_admin_session');
    res.redirect('/admin/login');
  };

  if (req.session) {
    return req.session.destroy(() => {
      goLogin();
    });
  }

  goLogin();
});

app.get('/admin', requireAdmin, (req, res) => {
  res.sendFile(
    path.join(__dirname, 'admin', 'dashboard.html')
  );
});

app.post('/admin/logout', requireAdmin, (req, res) => {
  req.session.destroy(error => {
    if (error) return res.status(503).send('Déconnexion temporairement indisponible. Veuillez réessayer.');
    res.clearCookie('ibn_admin_session', {
      httpOnly: true, sameSite: 'lax', secure: IS_PRODUCTION, path: '/'
    });
    res.redirect('/');
  });
});

/* ---------- CHANGER MOT DE PASSE ADMIN ---------- */

app.post('/api/admin/change-password', requireAdmin, async (req, res) => {
  try {
    const currentPassword = String(req.body.currentPassword || '');
    const newPassword = String(req.body.newPassword || '');
    const confirmPassword = String(req.body.confirmPassword || '');

    if (!currentPassword || !newPassword || !confirmPassword) {
      return res.status(400).json({
        ok: false,
        error: 'Tous les champs sont obligatoires.'
      });
    }

    if (newPassword.length < 8) {
      return res.status(400).json({
        ok: false,
        error: 'Le nouveau mot de passe doit contenir au moins 8 caractères.'
      });
    }

    if (newPassword !== confirmPassword) {
      return res.status(400).json({
        ok: false,
        error: 'Les deux nouveaux mots de passe ne correspondent pas.'
      });
    }

    const currentHash = getEffectiveAdminHash();

    const currentValid = await bcrypt.compare(
      currentPassword,
      currentHash
    );

    if (!currentValid) {
      return res.status(400).json({
        ok: false,
        error: 'Le mot de passe actuel est incorrect.'
      });
    }

    const samePassword = await bcrypt.compare(
      newPassword,
      currentHash
    );

    if (samePassword) {
      return res.status(400).json({
        ok: false,
        error: 'Choisissez un nouveau mot de passe différent.'
      });
    }

    const newHash = await bcrypt.hash(newPassword, 12);

    const storageDir = '/app/storage';
    fs.mkdirSync(storageDir, { recursive: true });

    const tempFile = ADMIN_CREDENTIALS_FILE + '.tmp';

    fs.writeFileSync(
      tempFile,
      JSON.stringify({
        passwordHash: newHash,
        updatedAt: new Date().toISOString()
      }, null, 2)
    );

    try {
      fs.chmodSync(tempFile, 0o600);
    } catch (_) {}

    fs.renameSync(
      tempFile,
      ADMIN_CREDENTIALS_FILE
    );

    return res.json({
      ok: true
    });

  } catch (err) {
    console.error('CHANGE_PASSWORD_ERROR');

    return res.status(500).json({
      ok: false,
      error: 'Impossible de modifier le mot de passe.'
    });
  }
});

/* ---------- API PRIVÉE DES PRIX ---------- */

/*
 * PostgreSQL est la source principale sur Railway.
 * En local, sans DATABASE_URL, l'application continue
 * automatiquement avec les fichiers JSON.
 */

async function readPricesStore() {
  if (!process.env.DATABASE_URL) {
    return loadPrices();
  }

  const result = await pool.query(
    'SELECT id, value, label FROM prices ORDER BY id'
  );

  const prices = {};

  for (const row of result.rows) {
    prices[row.id] = {
      value: row.value === null ? null : Number(row.value),
      label: String(row.label || '')
    };
  }

  return prices;
}

async function readPublicPricesStore() {
  // Preserve file-based prices for products outside the current Admin scope.
  // A PostgreSQL failure still propagates; it must never fall back to an old
  // managed price. Database records always override their legacy counterparts.
  const managed = await readPricesStore();
  return { ...loadPrices(), ...managed };
}

async function writePriceStore(id, price) {
  if (!process.env.DATABASE_URL) {
    const prices = loadPrices();

    prices[id] = price;

    savePrices(prices);

    return price;
  }

  const result = await pool.query(
    'UPDATE prices SET value=$2, label=$3, updated_at=NOW() WHERE id=$1 RETURNING id, value, label',
    [
      id,
      price.value,
      price.label
    ]
  );

  const row = result.rows[0];
  if (!row) throw new Error('Prix existant introuvable.');

  return {
    value: row.value === null ? null : Number(row.value),
    label: String(row.label || '')
  };
}

async function syncPriceFilesFromDb() {
  if (!process.env.DATABASE_URL) {
    return;
  }

  const prices = await readPricesStore();

  savePrices(prices);

  console.log(
    '✅ ' +
    Object.keys(prices).length +
    ' prix synchronisés depuis PostgreSQL.'
  );
}

app.get(
  '/api/admin/prices',
  requireAdmin,
  async (req, res) => {
    try {
      const prices = await readPricesStore();

      res.json({
        ok: true,
        prices
      });
    } catch (err) {
      console.error('READ_PRICES_ERROR', err);

      res.status(500).json({
        ok: false,
        error: 'Impossible de lire les prix.'
      });
    }
  }
);

app.post(
  '/api/admin/prices/:id',
  requireAdmin,
  async (req, res) => {
    try {
      const id = String(req.params.id || '');

      if (!/^[a-z0-9-]+$/i.test(id)) {
        return res.status(400).json({
          ok: false,
          error: 'Identifiant produit invalide.'
        });
      }

      const currentPrices = await readPricesStore();

      if (
        !Object.prototype.hasOwnProperty.call(
          currentPrices,
          id
        )
      ) {
        return res.status(404).json({
          ok: false,
          error: 'Produit introuvable.'
        });
      }

      const negotiable =
        req.body.negotiable === true ||
        req.body.negotiable === 'true';

      let price;

      if (negotiable) {
        price = {
          value: null,
          label: 'Prix à discuter'
        };
      } else {
        const value = Number(req.body.value);

        if (
          !Number.isInteger(value) ||
          value < 0 ||
          value > 1000000000
        ) {
          return res.status(400).json({
            ok: false,
            error: 'Prix incorrect.'
          });
        }

        let label =
          String(req.body.label || '').trim();

        if (!label) {
          label = formatPrice(value);
        }

        if (label.length > 80) {
          return res.status(400).json({
            ok: false,
            error: 'Libellé trop long.'
          });
        }

        price = {
          value,
          label
        };
      }

      const savedPrice =
        await writePriceStore(id, price);

      // The existing public script URL reads PostgreSQL directly; no generated
      // file write can turn a committed database update into a false failure.

      res.json({
        ok: true,
        id,
        price: savedPrice
      });
    } catch (err) {
      console.error('SAVE_PRICE_ERROR', err);

      res.status(500).json({
        ok: false,
        error: 'Impossible d’enregistrer le prix.'
      });
    }
  }
);


require('./product-admin-routes')(app, requireAdmin);
require('./admin-settings-routes')(app, requireAdmin, {
  hasDatabase: () => Boolean(process.env.DATABASE_URL),
  readManagedPrices: readPricesStore,
  readLocalPrices: loadPrices,
  sessionCookie: SESSION_COOKIE_OPTIONS,
  getVersion: () => process.env.RAILWAY_GIT_COMMIT_SHA || process.env.APP_VERSION || '1.0.2'
});

app.get('/api/prices',async(req,res)=>{
  res.set('Cache-Control','no-store, no-cache, must-revalidate');
  try {res.json({ok:true,prices:await readPublicPricesStore()});}
  catch (_) {res.status(503).json({ok:false,error:'Prix temporairement indisponibles.'});}
});
app.get('/prix-produits.js',async(req,res)=>{
  res.set('Cache-Control','no-store, no-cache, must-revalidate');
  res.type('application/javascript');
  try {res.send(require('./prices-public')(await readPublicPricesStore()));}
  catch (_) {res.status(503).send("console.error('Synchronisation des prix indisponible.');");}
});
const activities = require('./activities-routes')(app,requireAdmin,pool);
const transferTariffs = require('./transfer-tariff-routes')(app,requireAdmin,pool);
const wifiBusiness = require('./wifi-business-routes')(app,requireAdmin,pool);
app.get('/favicon.ico',(req,res)=>res.redirect('/icons/icon-192.png'));

app.get('/api/app-version', (req, res) => {
  res.set('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
  res.json({
    version:
      process.env.RAILWAY_GIT_COMMIT_SHA ||
      process.env.APP_VERSION ||
      '1.0.2'
  });
});

/* ---------- APPLICATION PUBLIQUE ---------- */

app.use(
  express.static(
    path.join(__dirname, 'public'),
    {
      setHeaders(res, filePath) {
        // Revalidate pages, worker and executable assets after each release.
        if (/\.(?:html|js|css)$/.test(filePath)) {
          res.setHeader('Cache-Control', 'no-store');
        } else if (filePath.includes('/catalogue/optimized/') || filePath.endsWith('/logo-display-v1.webp')) {
          res.setHeader('Cache-Control', 'public, max-age=3600, must-revalidate');
        }
      }
    }
  )
);


/* ===== INITIALISATION POSTGRESQL ===== */
async function start() {
  if (process.env.DATABASE_URL) {
    await initDb();
    await adminSessionStore.ready();
    console.log('Admin sessions: PostgreSQL persistent store initialized.');
    await activities.start();
    await transferTariffs.start();
    await wifiBusiness.start();
  }
  return app.listen(PORT, HOST, () => {
  console.log('');
  console.log('✅ Ibn_Djibril Niger Tech démarré');
  console.log(`🌍 Application : http://127.0.0.1:${PORT}`);
  console.log(`🔐 Admin       : http://127.0.0.1:${PORT}/admin`);
  console.log('');
});
}
if (require.main === module) start().catch(()=>{
  console.error('APP_INITIALIZATION_ERROR');
  process.exitCode=1;
  pool.end();
});
module.exports = {app,start,activities,transferTariffs,wifiBusiness,adminSessionStore,SESSION_COOKIE_OPTIONS};
