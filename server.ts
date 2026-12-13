import 'dotenv/config';
import crypto from 'crypto';
import express from 'express';
import fs from 'fs';
import path from 'path';
import { createServer as createViteServer } from 'vite';
import {
  bootstrapAdminCredential,
  createAdminToken,
  getAdminAuthStatus,
  requireAdminAuth,
  verifyAdminPasscode,
} from './server/auth';
import { getCronStatus, startDailyCronScheduler } from './server/services/cronScheduler';
import { validatePublicFeedUrl } from './server/services/feedParser';
import {
  exportPublicJsonFeedSnapshot,
  runDailySyncService,
} from './server/services/syncService';
import { readDatabase, writeDatabase } from './server/store';
import {
  generateSitemapXml,
  isOfficialApplicationUrl,
  isOfficialRecruitmentUrl,
  slugifyJobTitle,
  validateSafeHttpUrl,
} from './shared/portalLogic';
import type {
  AdmitCardItem,
  AdmissionItem,
  AnswerKeyItem,
  CategoryItem,
  JobPosting,
  PortalPayload,
  ResultItem,
  SyllabusItem,
} from './shared/types';

const PORT = 3000;

function sanitizeString(value: unknown, maxLen = 400): string {
  if (typeof value !== 'string') return '';
  return value.trim().slice(0, maxLen);
}

function getBaseUrl(req: express.Request): string {
  const configured = process.env.APP_URL?.trim();
  if (configured && configured !== 'MY_APP_URL') {
    return configured.replace(/\/+$/, '');
  }
  const proto = req.headers['x-forwarded-proto'] || req.protocol || 'http';
  const host = req.headers['x-forwarded-host'] || req.headers.host || `localhost:${PORT}`;
  return `${proto}://${host}`;
}

async function createApp() {
  const app = express();
  app.use(express.json({ limit: '1mb' }));

  // Start daily background cron scheduler & run initial open-jobs sync
  startDailyCronScheduler();
  const initialDb = readDatabase();
  if (initialDb.syncLogs.length <= 1) {
    await runDailySyncService('scheduled_cron');
  } else {
    exportPublicJsonFeedSnapshot();
  }

  // --- SEO Endpoints ---
  app.get('/sitemap.xml', (req, res) => {
    const db = readDatabase();
    const xml = generateSitemapXml(getBaseUrl(req), db.jobs);
    res.setHeader('Content-Type', 'application/xml; charset=utf-8');
    res.send(xml);
  });

  app.get('/robots.txt', (req, res) => {
    const base = getBaseUrl(req);
    res.setHeader('Content-Type', 'text/plain; charset=utf-8');
    res.send(`User-agent: *\nAllow: /\nDisallow: /admin\nSitemap: ${base}/sitemap.xml\n`);
  });

  // --- Public Portal API ---
  app.get('/api/portal', (_req, res) => {
    const db = readDatabase();
    const payload: PortalPayload = {
      jobs: db.jobs,
      expiredJobsCount: db.expiredJobs.length + (db.archivedExpiredCount ?? 0),
      admitCards: db.admitCards,
      results: db.results,
      answerKeys: db.answerKeys,
      syllabus: db.syllabus,
      admissions: db.admissions,
      categories: db.categories,
      syncLogs: db.syncLogs,
      cronStatus: getCronStatus(),
      subscriberCount: db.subscribers.length,
      customFeedUrl: db.customFeedUrl ?? null,
    };
    res.json(payload);
  });

  // Live JSON Feed Endpoint (can be consumed directly or mirrored via GitHub Actions)
  app.get('/api/feeds/jobs.json', (_req, res) => {
    const db = readDatabase();
    res.json({
      generatedAt: new Date().toISOString(),
      portal: 'Bharat Sarkari Jobs Portal',
      counts: {
        jobs: db.jobs.length,
        admitCards: db.admitCards.length,
        results: db.results.length,
        answerKeys: db.answerKeys.length,
      },
      jobs: db.jobs,
      admitCards: db.admitCards,
      results: db.results,
      answerKeys: db.answerKeys,
    });
  });

  // Visitor-safe throttled sync refresh
  let lastVisitorRefreshAt = 0;
  app.post('/api/sync/refresh', async (_req, res) => {
    const nowMs = Date.now();
    if (nowMs - lastVisitorRefreshAt < 10_000) {
      const db = readDatabase();
      res.json({
        refreshed: true,
        jobsCount: db.jobs.length,
        summary: `Showing all ${db.jobs.length} currently open recruitment notifications.`,
      });
      return;
    }
    lastVisitorRefreshAt = nowMs;
    const logEntry = await runDailySyncService('scheduled_cron');
    const db = readDatabase();
    res.json({
      refreshed: true,
      jobsCount: db.jobs.length,
      summary: logEntry.summary,
    });
  });

  app.get('/api/jobs/:slug', (req, res) => {
    const db = readDatabase();
    const slug = sanitizeString(req.params.slug, 150);
    const job = db.jobs.find((item) => item.slug === slug);
    if (!job) {
      res.status(404).json({ error: 'Job notification not found.' });
      return;
    }
    res.json(job);
  });

  app.post('/api/subscribe', (req, res) => {
    const email = sanitizeString(req.body?.email, 190).toLowerCase();
    const preferredCategory = sanitizeString(req.body?.preferredCategory, 100) || 'All';
    const preferredQualification =
      sanitizeString(req.body?.preferredQualification, 100) || 'All';
    const channelRaw = sanitizeString(req.body?.channel, 20);
    const channel: 'email' | 'web_push' | 'both' =
      channelRaw === 'web_push' || channelRaw === 'both' ? channelRaw : 'email';

    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      res.status(400).json({ error: 'Please enter a valid email address.' });
      return;
    }

    const db = readDatabase();
    const existing = db.subscribers.find((sub) => sub.email === email);
    if (existing) {
      existing.preferredCategory = preferredCategory;
      existing.preferredQualification = preferredQualification;
      existing.channel = channel;
      writeDatabase(db);
      res.json({
        message: 'Alert preferences updated for your email.',
        subscriberCount: db.subscribers.length,
      });
      return;
    }

    db.subscribers.unshift({
      id: `sub-${crypto.randomUUID().slice(0, 8)}`,
      email,
      preferredCategory,
      preferredQualification,
      channel,
      subscribedAt: new Date().toISOString(),
    });
    writeDatabase(db);
    res.status(201).json({
      message: 'Subscribed to daily Bharat Sarkari Jobs alerts.',
      subscriberCount: db.subscribers.length,
    });
  });

  // --- Admin Auth Routes ---
  app.get('/api/admin/status', (_req, res) => {
    res.json(getAdminAuthStatus());
  });

  app.post('/api/admin/bootstrap', (req, res) => {
    const password = typeof req.body?.password === 'string' ? req.body.password : '';
    if (password.length < 8) {
      res.status(400).json({ error: 'Admin password must be at least 8 characters.' });
      return;
    }
    const ok = bootstrapAdminCredential(password);
    if (!ok) {
      res.status(409).json({
        error: 'Admin credential is already configured. Please sign in instead.',
      });
      return;
    }
    const token = createAdminToken();
    exportPublicJsonFeedSnapshot();
    res.status(201).json({ token, message: 'Admin password configured successfully.' });
  });

  app.post('/api/admin/login', (req, res) => {
    const password = typeof req.body?.password === 'string' ? req.body.password : '';
    if (!password) {
      res.status(400).json({ error: 'Password is required.' });
      return;
    }
    const status = getAdminAuthStatus();
    if (status.needsBootstrap) {
      res.status(400).json({ error: 'Please complete first-run admin setup first.' });
      return;
    }
    if (!verifyAdminPasscode(password)) {
      res.status(401).json({ error: 'Invalid admin credentials.' });
      return;
    }
    const token = createAdminToken();
    res.json({ token });
  });

  // --- Protected Admin CRUD Routes ---
  app.post('/api/admin/jobs', requireAdminAuth, (req, res) => {
    const body = req.body ?? {};
    const title = sanitizeString(body.title, 255);
    const departmentName = sanitizeString(body.departmentName, 200);
    const advtNumber = sanitizeString(body.advtNumber, 120);
    const lastDateToApply = sanitizeString(body.lastDateToApply, 20);
    const applicationStartDate = sanitizeString(body.applicationStartDate, 20);
    const officialNotificationPdf = sanitizeString(body.officialNotificationPdf, 500);
    const applyOnlineLink = sanitizeString(body.applyOnlineLink, 500);

    if (!title || !departmentName || !advtNumber || !lastDateToApply) {
      res.status(400).json({
        error: 'Title, department name, advertisement number, and last date are required.',
      });
      return;
    }
    if (
      !isOfficialRecruitmentUrl(officialNotificationPdf) ||
      !isOfficialApplicationUrl(applyOnlineLink)
    ) {
      res.status(400).json({
        error: 'Use a specific official HTTPS application page and an official notification page.',
      });
      return;
    }

    const db = readDatabase();
    const baseSlug = slugifyJobTitle(title, advtNumber);
    const uniqueSlug = db.jobs.some((j) => j.slug === baseSlug)
      ? `${baseSlug}-${crypto.randomUUID().slice(0, 4)}`
      : baseSlug;

    const qualifications = Array.isArray(body.qualifications)
      ? body.qualifications
          .map((q: unknown) => sanitizeString(q, 80))
          .filter(Boolean)
      : ['Graduates'];

    const newJob: JobPosting = {
      id: `job-${crypto.randomUUID().slice(0, 8)}`,
      slug: uniqueSlug,
      title,
      departmentName,
      advtNumber,
      applicationStartDate:
        applicationStartDate || new Date().toISOString().slice(0, 10),
      lastDateToApply,
      examDate: sanitizeString(body.examDate, 100) || 'To Be Notified',
      salaryDetails: sanitizeString(body.salaryDetails, 200) || 'As per Govt Pay Matrix',
      totalVacancies: Math.max(1, Number(body.totalVacancies) || 1),
      jobLocation: sanitizeString(body.jobLocation, 150) || 'All India',
      state: sanitizeString(body.state, 100) || 'All India',
      officialNotificationPdf,
      applyOnlineLink,
      category: sanitizeString(body.category, 100) || 'State Government Jobs',
      qualifications,
      ageLimit: {
        minAge: Math.max(16, Number(body.minAge) || 18),
        maxAge: Math.max(18, Number(body.maxAge) || 30),
        relaxationScSt: sanitizeString(body.relaxationScSt, 120) || '5 Years',
        relaxationObc: sanitizeString(body.relaxationObc, 120) || '3 Years',
        relaxationPwd:
          sanitizeString(body.relaxationPwd, 150) || 'As per Government Rules',
      },
      shortDescription:
        sanitizeString(body.shortDescription, 800) ||
        `${departmentName} recruitment notification (${advtNumber}).`,
      sourcePortal: 'Admin Published',
      isTrending: Boolean(body.isTrending),
      createdAt: new Date().toISOString(),
    };

    db.jobs.unshift(newJob);
    writeDatabase(db);
    res.status(201).json(newJob);
  });

  app.put('/api/admin/jobs/:id', requireAdminAuth, (req, res) => {
    const id = sanitizeString(req.params.id, 80);
    const body = req.body ?? {};
    const db = readDatabase();
    const index = db.jobs.findIndex((j) => j.id === id);
    if (index === -1) {
      res.status(404).json({ error: 'Job not found.' });
      return;
    }

    const current = db.jobs[index];
    const title = sanitizeString(body.title, 255) || current.title;
    const departmentName =
      sanitizeString(body.departmentName, 200) || current.departmentName;
    const officialNotificationPdf = body.officialNotificationPdf
      ? sanitizeString(body.officialNotificationPdf, 500)
      : current.officialNotificationPdf;
    const applyOnlineLink = body.applyOnlineLink
      ? sanitizeString(body.applyOnlineLink, 500)
      : current.applyOnlineLink;

    if (
      !isOfficialRecruitmentUrl(officialNotificationPdf) ||
      !isOfficialApplicationUrl(applyOnlineLink)
    ) {
      res.status(400).json({
        error: 'Use a specific official HTTPS application page and an official notification page.',
      });
      return;
    }

    const updated: JobPosting = {
      ...current,
      title,
      departmentName,
      advtNumber: sanitizeString(body.advtNumber, 120) || current.advtNumber,
      applicationStartDate:
        sanitizeString(body.applicationStartDate, 20) || current.applicationStartDate,
      lastDateToApply:
        sanitizeString(body.lastDateToApply, 20) || current.lastDateToApply,
      examDate: sanitizeString(body.examDate, 100) || current.examDate,
      salaryDetails: sanitizeString(body.salaryDetails, 200) || current.salaryDetails,
      totalVacancies: Math.max(
        1,
        Number(body.totalVacancies) || current.totalVacancies
      ),
      jobLocation: sanitizeString(body.jobLocation, 150) || current.jobLocation,
      state: sanitizeString(body.state, 100) || current.state,
      officialNotificationPdf,
      applyOnlineLink,
      category: sanitizeString(body.category, 100) || current.category,
      qualifications: Array.isArray(body.qualifications)
        ? body.qualifications.map((q: unknown) => sanitizeString(q, 80)).filter(Boolean)
        : current.qualifications,
      ageLimit: {
        minAge: Number(body.minAge) || current.ageLimit.minAge,
        maxAge: Number(body.maxAge) || current.ageLimit.maxAge,
        relaxationScSt:
          sanitizeString(body.relaxationScSt, 120) || current.ageLimit.relaxationScSt,
        relaxationObc:
          sanitizeString(body.relaxationObc, 120) || current.ageLimit.relaxationObc,
        relaxationPwd:
          sanitizeString(body.relaxationPwd, 150) || current.ageLimit.relaxationPwd,
      },
      shortDescription:
        sanitizeString(body.shortDescription, 800) || current.shortDescription,
      isTrending:
        typeof body.isTrending === 'boolean' ? body.isTrending : current.isTrending,
    };

    db.jobs[index] = updated;
    writeDatabase(db);
    res.json(updated);
  });

  app.delete('/api/admin/jobs/:id', requireAdminAuth, (req, res) => {
    const id = sanitizeString(req.params.id, 80);
    const db = readDatabase();
    const before = db.jobs.length;
    db.jobs = db.jobs.filter((j) => j.id !== id);
    if (db.jobs.length === before) {
      res.status(404).json({ error: 'Job not found.' });
      return;
    }
    writeDatabase(db);
    res.json({ deleted: true, id });
  });

  app.post('/api/admin/admit-cards', requireAdminAuth, (req, res) => {
    const body = req.body ?? {};
    const examName = sanitizeString(body.examName, 255);
    const organization = sanitizeString(body.organization, 200);
    if (!examName || !organization) {
      res.status(400).json({ error: 'Exam name and organization are required.' });
      return;
    }
    const db = readDatabase();
    const item: AdmitCardItem = {
      id: `ac-${crypto.randomUUID().slice(0, 8)}`,
      slug: slugifyJobTitle(examName, 'admit-card'),
      examName,
      organization,
      category: sanitizeString(body.category, 100) || 'SSC Jobs',
      releaseDate:
        sanitizeString(body.releaseDate, 20) || new Date().toISOString().slice(0, 10),
      examDate: sanitizeString(body.examDate, 100) || 'Upcoming',
      downloadUrl: validateSafeHttpUrl(
        sanitizeString(body.downloadUrl, 500) || 'https://ssc.gov.in/'
      ),
      officialSiteUrl: validateSafeHttpUrl(
        sanitizeString(body.officialSiteUrl, 500) || 'https://ssc.gov.in/'
      ),
      status: body.status === 'upcoming' ? 'upcoming' : 'available',
      createdAt: new Date().toISOString(),
    };
    db.admitCards.unshift(item);
    writeDatabase(db);
    res.status(201).json(item);
  });

  app.delete('/api/admin/admit-cards/:id', requireAdminAuth, (req, res) => {
    const id = sanitizeString(req.params.id, 80);
    const db = readDatabase();
    db.admitCards = db.admitCards.filter((item) => item.id !== id);
    writeDatabase(db);
    res.json({ deleted: true });
  });

  app.post('/api/admin/results', requireAdminAuth, (req, res) => {
    const body = req.body ?? {};
    const examName = sanitizeString(body.examName, 255);
    const organization = sanitizeString(body.organization, 200);
    if (!examName || !organization) {
      res.status(400).json({ error: 'Exam name and organization are required.' });
      return;
    }
    const db = readDatabase();
    const item: ResultItem = {
      id: `res-${crypto.randomUUID().slice(0, 8)}`,
      slug: slugifyJobTitle(examName, 'result'),
      examName,
      organization,
      category: sanitizeString(body.category, 100) || 'SSC Jobs',
      resultDate:
        sanitizeString(body.resultDate, 20) || new Date().toISOString().slice(0, 10),
      resultType: sanitizeString(body.resultType, 100) || 'Merit List PDF',
      downloadUrl: validateSafeHttpUrl(
        sanitizeString(body.downloadUrl, 500) || 'https://ssc.gov.in/'
      ),
      cutoffNotes: sanitizeString(body.cutoffNotes, 255) || 'Official Merit List Released',
      createdAt: new Date().toISOString(),
    };
    db.results.unshift(item);
    writeDatabase(db);
    res.status(201).json(item);
  });

  app.delete('/api/admin/results/:id', requireAdminAuth, (req, res) => {
    const id = sanitizeString(req.params.id, 80);
    const db = readDatabase();
    db.results = db.results.filter((item) => item.id !== id);
    writeDatabase(db);
    res.json({ deleted: true });
  });

  app.post('/api/admin/answer-keys', requireAdminAuth, (req, res) => {
    const body = req.body ?? {};
    const examName = sanitizeString(body.examName, 255);
    const organization = sanitizeString(body.organization, 200);
    if (!examName || !organization) {
      res.status(400).json({ error: 'Exam name and organization are required.' });
      return;
    }
    const db = readDatabase();
    const item: AnswerKeyItem = {
      id: `ak-${crypto.randomUUID().slice(0, 8)}`,
      slug: slugifyJobTitle(examName, 'answer-key'),
      examName,
      organization,
      examDate: sanitizeString(body.examDate, 100) || 'Recently Held',
      releaseDate:
        sanitizeString(body.releaseDate, 20) || new Date().toISOString().slice(0, 10),
      objectionLastDate: sanitizeString(body.objectionLastDate, 100) || 'Check Notice',
      downloadUrl: validateSafeHttpUrl(
        sanitizeString(body.downloadUrl, 500) || 'https://ssc.gov.in/'
      ),
      createdAt: new Date().toISOString(),
    };
    db.answerKeys.unshift(item);
    writeDatabase(db);
    res.status(201).json(item);
  });

  app.delete('/api/admin/answer-keys/:id', requireAdminAuth, (req, res) => {
    const id = sanitizeString(req.params.id, 80);
    const db = readDatabase();
    db.answerKeys = db.answerKeys.filter((item) => item.id !== id);
    writeDatabase(db);
    res.json({ deleted: true });
  });

  app.post('/api/admin/syllabus', requireAdminAuth, (req, res) => {
    const body = req.body ?? {};
    const examName = sanitizeString(body.examName, 255);
    const organization = sanitizeString(body.organization, 200);
    if (!examName || !organization) {
      res.status(400).json({ error: 'Exam name and organization are required.' });
      return;
    }
    const db = readDatabase();
    const item: SyllabusItem = {
      id: `syl-${crypto.randomUUID().slice(0, 8)}`,
      slug: slugifyJobTitle(examName, 'syllabus'),
      examName,
      organization,
      examPattern: sanitizeString(body.examPattern, 255) || 'CBT + Skill Test',
      subjectsSummary:
        sanitizeString(body.subjectsSummary, 500) || 'General Awareness, Reasoning, Quantitative Aptitude',
      pdfUrl: validateSafeHttpUrl(
        sanitizeString(body.pdfUrl, 500) || 'https://upsc.gov.in/'
      ),
      updatedYear: Number(body.updatedYear) || 2026,
    };
    db.syllabus.unshift(item);
    writeDatabase(db);
    res.status(201).json(item);
  });

  app.delete('/api/admin/syllabus/:id', requireAdminAuth, (req, res) => {
    const id = sanitizeString(req.params.id, 80);
    const db = readDatabase();
    db.syllabus = db.syllabus.filter((item) => item.id !== id);
    writeDatabase(db);
    res.json({ deleted: true });
  });

  app.post('/api/admin/admissions', requireAdminAuth, (req, res) => {
    const body = req.body ?? {};
    const programName = sanitizeString(body.programName, 255);
    const conductingBody = sanitizeString(body.conductingBody, 200);
    if (!programName || !conductingBody) {
      res.status(400).json({ error: 'Program name and conducting body are required.' });
      return;
    }
    const db = readDatabase();
    const item: AdmissionItem = {
      id: `adm-${crypto.randomUUID().slice(0, 8)}`,
      slug: slugifyJobTitle(programName, 'admission'),
      programName,
      conductingBody,
      admissionLevel: sanitizeString(body.admissionLevel, 100) || 'Entrance Exam',
      lastDate: sanitizeString(body.lastDate, 20) || '2027-01-31',
      eligibility: sanitizeString(body.eligibility, 255) || '12th Pass / Graduate',
      applyUrl: validateSafeHttpUrl(
        sanitizeString(body.applyUrl, 500) || 'https://exams.nta.ac.in/'
      ),
      brochurePdfUrl: validateSafeHttpUrl(
        sanitizeString(body.brochurePdfUrl, 500) || 'https://exams.nta.ac.in/'
      ),
    };
    db.admissions.unshift(item);
    writeDatabase(db);
    res.status(201).json(item);
  });

  app.delete('/api/admin/admissions/:id', requireAdminAuth, (req, res) => {
    const id = sanitizeString(req.params.id, 80);
    const db = readDatabase();
    db.admissions = db.admissions.filter((item) => item.id !== id);
    writeDatabase(db);
    res.json({ deleted: true });
  });

  app.post('/api/admin/categories', requireAdminAuth, (req, res) => {
    const name = sanitizeString(req.body?.name, 100);
    const description = sanitizeString(req.body?.description, 255);
    if (!name) {
      res.status(400).json({ error: 'Category name is required.' });
      return;
    }
    const db = readDatabase();
    const item: CategoryItem = {
      id: `cat-${crypto.randomUUID().slice(0, 6)}`,
      name,
      slug: slugifyJobTitle(name),
      description: description || `${name} recruitment notifications`,
      isFeatured: true,
    };
    db.categories.push(item);
    writeDatabase(db);
    res.status(201).json(item);
  });

  app.delete('/api/admin/categories/:id', requireAdminAuth, (req, res) => {
    const id = sanitizeString(req.params.id, 80);
    const db = readDatabase();
    db.categories = db.categories.filter((c) => c.id !== id);
    writeDatabase(db);
    res.json({ deleted: true });
  });

  app.post('/api/admin/sync', requireAdminAuth, async (req, res) => {
    const rawFeedUrl =
      typeof req.body?.customFeedUrl === 'string' ? req.body.customFeedUrl.trim() : undefined;

    if (rawFeedUrl !== undefined) {
      const db = readDatabase();
      if (rawFeedUrl === '') {
        db.customFeedUrl = null;
        writeDatabase(db);
      } else {
        const safeUrl = validatePublicFeedUrl(rawFeedUrl);
        if (!safeUrl) {
          res.status(400).json({
            error: 'Feed URL must be a valid public HTTPS URL (no localhost or private IPs).',
          });
          return;
        }
        db.customFeedUrl = safeUrl;
        writeDatabase(db);
      }
    }

    const logEntry = await runDailySyncService('manual_admin');
    res.json(logEntry);
  });

  // --- Frontend Serving (Vite Dev Middleware or Static Production) ---
  if (process.env.NODE_ENV === 'production') {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  } else {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
    app.get('*', async (req, res, next) => {
      try {
        const indexPath = path.resolve(process.cwd(), 'index.html');
        let template = fs.readFileSync(indexPath, 'utf-8');
        template = await vite.transformIndexHtml(req.originalUrl, template);
        res.status(200).set({ 'Content-Type': 'text/html' }).end(template);
      } catch (err) {
        next(err);
      }
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Bharat Sarkari Jobs Portal listening on http://0.0.0.0:${PORT}`);
  });
}

createApp();
