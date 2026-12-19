# SidePark AI 🚗

**Discover. Share. Park.**

SidePark AI is an AI-powered smart parking discovery and sharing platform for urban India. It connects drivers who need parking with owners who want to share their unused spaces. The first target city is **Nagpur, Maharashtra**.

## 🌟 Features

- **Smart Parking Discovery**: find parking spaces across Nagpur with filters for price, vehicle type, covered parking and availability.
- **Interactive Map**: browse listings on a Leaflet + OpenStreetMap map.
- **SidePark Share**: owners can list and manage their unused parking spaces.
- **Booking & Reservations**: time-slot booking, conflict checks, per-hour and per-day pricing with a daily cap.
- **AI Parking Assistant**: Gemini-powered chat that understands English, Hindi and Hinglish, and searches parking in natural language.
- **Admin Dashboard**: user moderation, listing approval, analytics, CSV exports and activity logs.
- **Notifications**: in-app updates for booking activity.

> 💳 **Payments are simulated.** This project uses a demo payment flow and does not process real money.

## 🛠️ Tech Stack

| Layer | Technologies |
|---|---|
| Frontend | React, TypeScript, Vite |
| Backend | Node.js, Express |
| Database & Auth | Firebase Cloud Firestore, Firebase Authentication |
| AI | Google Gemini API |
| Maps | Leaflet, OpenStreetMap |

## 🏗️ Modules

1. Driver module
2. Parking owner module
3. Booking and reservation module
4. AI assistant module
5. Admin management module
6. Analytics and reporting module

## 🚀 Getting Started

### Prerequisites
- Node.js 20+
- A Firebase project (Authentication + Firestore enabled)
- A Gemini API key

### Setup
```bash
git clone https://github.com/Raushan-prakash/SidePark-AI.git
cd SidePark-AI
npm install
```

Create a local `.env` file (never commit it) using `.env.example` as a template:

```
GEMINI_API_KEY=your_gemini_api_key
```

Add your own Firebase web configuration locally (see `src/firebase/client.ts`). The config file is listed in `.gitignore` and must not be committed.

### Run
```bash
npm run dev
```

### Deploy Firebase rules
```bash
firebase deploy --only firestore:rules,storage
```

## 🔐 Security

- API keys are read on the server from environment variables and are never exposed to the browser.
- Firebase Authentication with role-based access (driver, owner, admin).
- Firestore and Storage security rules protect user, listing and booking data.
- Admin routes require a verified Firebase ID token.
- **Never commit** `.env`, Firebase config files, service account keys or any credentials.

Found a vulnerability? Please open a private security advisory on GitHub instead of a public issue.

## 🎯 Objective

Reduce parking search time, improve utilization of unused parking spaces, and give owners a way to earn from them.

## 📄 License

All rights reserved. Contact the author for permission before reuse.

## 👨‍💻 Author

**Raushan Prakash**: [GitHub](https://github.com/Raushan-prakash)
