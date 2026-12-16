export const PORTAL_STYLES_CSS = `
.portal-page {
  position: relative;
  min-height: 100vh;
  min-height: 100dvh;
  width: 100%;
  overflow: hidden;
  background: #141e19;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  padding: clamp(24px, 4vw, 48px) clamp(14px, 3vw, 28px);
  box-sizing: border-box;
}
.portal-bg {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  background-color: #141e19;
  background-image: url("/images/hero-fleet.jpg?v=2");
  background-size: cover;
  background-position: center 58%;
  background-repeat: no-repeat;
  transform: scale(1.02);
  pointer-events: none;
  z-index: 0;
}
.portal-scrim {
  position: absolute;
  inset: 0;
  background:
    linear-gradient(180deg, rgba(24, 36, 30, 0.86) 0%, rgba(20, 32, 26, 0.66) 46%, rgba(11, 20, 15, 0.84) 100%),
    radial-gradient(circle at 50% 34%, rgba(26, 40, 33, 0.35) 0%, rgba(10, 18, 14, 0.56) 100%);
  pointer-events: none;
  z-index: 0;
}
.portal-inner {
  position: relative;
  z-index: 1;
  width: 100%;
  max-width: 880px;
  margin: 0 auto;
  display: flex;
  flex-direction: column;
  align-items: center;
}
.portal-institution {
  display: flex;
  flex-direction: column;
  align-items: center;
  text-align: center;
  margin-bottom: clamp(28px, 4vw, 42px);
}
.portal-crest-link {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  margin-bottom: 18px;
  transition: transform 220ms cubic-bezier(0.22, 1, 0.36, 1);
}
.portal-crest-link:hover {
  transform: scale(1.05);
}
.portal-crest-img {
  display: block;
  width: clamp(74px, 8vw, 90px);
  height: clamp(74px, 8vw, 90px);
  object-fit: contain;
  filter: drop-shadow(0 8px 20px rgba(0, 0, 0, 0.32));
}
.portal-brand-row {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: clamp(12px, 2vw, 22px);
  margin-bottom: 12px;
  max-width: 100%;
}
.portal-brand-rule {
  display: block;
  width: clamp(28px, 5vw, 58px);
  height: 2px;
  border-radius: 999px;
  flex-shrink: 0;
}
.portal-brand-rule-left {
  background: linear-gradient(90deg, rgba(240, 216, 118, 0) 0%, rgba(240, 216, 118, 0.92) 100%);
}
.portal-brand-rule-right {
  background: linear-gradient(270deg, rgba(240, 216, 118, 0) 0%, rgba(240, 216, 118, 0.92) 100%);
}
.portal-univ-title {
  margin: 0;
  font-family: var(--font-display);
  font-size: clamp(1.15rem, 2.7vw, 2.05rem);
  font-weight: 800;
  letter-spacing: 0.14em;
  line-height: 1.15;
  text-transform: uppercase;
  color: #f0d876;
  text-shadow: 0 4px 20px rgba(0, 0, 0, 0.28);
}
.portal-univ-sub {
  margin: 0;
  font-size: clamp(0.95rem, 1.35vw, 1.08rem);
  font-weight: 600;
  letter-spacing: -0.01em;
  color: rgba(255, 255, 255, 0.94);
  text-shadow: 0 2px 12px rgba(0, 0, 0, 0.26);
}
.portal-chooser-stage {
  width: 100%;
  display: flex;
  flex-direction: column;
  align-items: center;
}
.portal-card-grid {
  width: 100%;
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: clamp(16px, 2.2vw, 22px);
}
.portal-role-card {
  position: relative;
  overflow: hidden;
  appearance: none;
  -webkit-appearance: none;
  font-family: inherit;
  border: 1px solid rgba(255, 255, 255, 0.38);
  border-radius: 26px;
  background: rgba(255, 255, 255, 0.91);
  backdrop-filter: blur(20px);
  -webkit-backdrop-filter: blur(20px);
  min-height: 224px;
  padding: clamp(28px, 3.4vw, 36px) clamp(18px, 2.2vw, 24px);
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  text-align: center;
  cursor: pointer;
  box-shadow: 0 20px 48px rgba(0, 0, 0, 0.34), 0 1px 2px rgba(0, 0, 0, 0.18);
  transition: transform 260ms cubic-bezier(0.22, 1, 0.36, 1),
    box-shadow 260ms cubic-bezier(0.22, 1, 0.36, 1),
    border-color 260ms cubic-bezier(0.22, 1, 0.36, 1),
    background-color 260ms cubic-bezier(0.22, 1, 0.36, 1);
}
.portal-role-card:hover {
  transform: translateY(-6px);
  background: rgba(255, 255, 255, 0.98);
  border-color: rgba(240, 216, 118, 0.9);
  box-shadow: 0 28px 58px rgba(0, 0, 0, 0.44), 0 0 0 1px rgba(240, 216, 118, 0.35);
}
.portal-role-card:active {
  transform: translateY(-2px) scale(0.99);
}
.portal-icon-circle {
  width: 60px;
  height: 60px;
  border-radius: 50%;
  background: #eef8f1;
  border: 1.5px solid rgba(14, 116, 59, 0.22);
  box-shadow: 0 8px 20px rgba(2, 60, 20, 0.1);
  color: #023c14;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  margin-bottom: 18px;
  transition: background-color 240ms cubic-bezier(0.22, 1, 0.36, 1),
    color 240ms cubic-bezier(0.22, 1, 0.36, 1),
    border-color 240ms cubic-bezier(0.22, 1, 0.36, 1),
    transform 240ms cubic-bezier(0.22, 1, 0.36, 1),
    box-shadow 240ms cubic-bezier(0.22, 1, 0.36, 1);
}
.portal-role-card:hover .portal-icon-circle {
  background: #023c14;
  border-color: #023c14;
  color: #f0d876;
  transform: scale(1.06);
  box-shadow: 0 12px 24px rgba(2, 60, 20, 0.28);
}
.portal-role-title {
  display: block;
  font-size: 1.15rem;
  font-weight: 800;
  letter-spacing: -0.025em;
  color: #023c14;
  margin-bottom: 6px;
}
.portal-role-desc {
  display: block;
  font-size: 0.84rem;
  line-height: 1.48;
  color: #3f5748;
  max-width: 22ch;
}
.portal-foot-note {
  margin-top: 26px;
  text-align: center;
  font-size: 0.86rem;
}
.portal-foot-note a {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 8px 18px;
  border-radius: 999px;
  background: rgba(255, 255, 255, 0.1);
  border: 1px solid rgba(255, 255, 255, 0.22);
  backdrop-filter: blur(10px);
  -webkit-backdrop-filter: blur(10px);
  color: rgba(255, 255, 255, 0.92);
  font-weight: 600;
  text-decoration: none;
  transition: background-color 180ms ease, border-color 180ms ease, color 180ms ease;
}
.portal-foot-note a:hover {
  background: rgba(255, 255, 255, 0.18);
  border-color: rgba(240, 216, 118, 0.65);
  color: #f0d876;
  text-decoration: none;
}

/* Minimal Role Sign-In Card */
.portal-simple-wrap {
  position: relative;
  z-index: 1;
  width: 100%;
  max-width: 410px;
  margin: 0 auto;
  animation: portalCardIn 280ms cubic-bezier(0.22, 1, 0.36, 1) both;
}
.portal-simple-card {
  width: 100%;
  border-radius: 26px;
  background: rgba(255, 255, 255, 0.95);
  backdrop-filter: blur(20px);
  -webkit-backdrop-filter: blur(20px);
  border: 1px solid rgba(255, 255, 255, 0.55);
  padding: clamp(26px, 4vw, 34px);
  box-shadow: 0 28px 64px rgba(0, 0, 0, 0.42), 0 1px 2px rgba(0, 0, 0, 0.16);
  box-sizing: border-box;
}
.portal-back-link {
  appearance: none;
  -webkit-appearance: none;
  border: none;
  background: transparent;
  padding: 0;
  margin-bottom: 14px;
  font-family: inherit;
  font-size: 0.84rem;
  font-weight: 700;
  color: #0e743b;
  cursor: pointer;
  transition: color 160ms ease, transform 160ms ease;
}
.portal-back-link:hover {
  color: #023c14;
  transform: translateX(-2px);
}
.portal-simple-head {
  display: flex;
  flex-direction: column;
  align-items: center;
  text-align: center;
  margin-bottom: 24px;
}
.portal-simple-crest {
  display: block;
  width: 54px;
  height: 54px;
  object-fit: contain;
  margin-bottom: 14px;
}
.portal-simple-head h1 {
  margin: 0 0 6px;
  font-size: 1.4rem;
  font-weight: 800;
  letter-spacing: -0.03em;
  color: #023c14;
}
.portal-simple-head p {
  margin: 0;
  font-size: 0.86rem;
  color: #4b6355;
}

.portal-auth-form {
  display: flex;
  flex-direction: column;
  gap: 16px;
}
.portal-field label {
  display: block;
  font-size: 0.82rem;
  font-weight: 700;
  color: #023c14;
  margin-bottom: 6px;
}
.portal-label-row {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 8px;
}
.portal-forgot-link {
  font-size: 0.78rem;
  font-weight: 600;
  color: #0e743b;
  text-decoration: none;
}
.portal-forgot-link:hover {
  color: #023c14;
  text-decoration: underline;
}
.portal-field input {
  width: 100%;
  height: 46px;
  padding: 0 14px;
  border: 1.5px solid rgba(2, 60, 20, 0.16);
  border-radius: 12px;
  font-family: inherit;
  font-size: 0.93rem;
  color: #0b1a10;
  background: #ffffff;
  box-sizing: border-box;
  transition: border-color 180ms ease, box-shadow 180ms ease;
}
.portal-field input:focus {
  border-color: #0e743b;
  box-shadow: 0 0 0 4px rgba(14, 116, 59, 0.14);
  outline: none;
}
.portal-input-wrap {
  position: relative;
  display: flex;
  align-items: center;
}
.portal-toggle-pw {
  position: absolute;
  right: 10px;
  border: none;
  background: transparent;
  color: #0e743b;
  font-family: inherit;
  font-size: 0.78rem;
  font-weight: 700;
  padding: 4px 6px;
  cursor: pointer;
}
.portal-toggle-pw:hover {
  color: #023c14;
}
.portal-error-box {
  padding: 10px 12px;
  border-radius: 10px;
  background: #fef2f2;
  border: 1px solid #fecaca;
  color: #b91c1c;
  font-size: 0.83rem;
  font-weight: 600;
  line-height: 1.42;
}
.portal-submit-btn {
  width: 100%;
  height: 48px;
  margin-top: 4px;
  border: none;
  border-radius: 12px;
  background: #023c14;
  color: #ffffff;
  font-family: inherit;
  font-size: 0.94rem;
  font-weight: 700;
  cursor: pointer;
  box-shadow: 0 6px 18px rgba(2, 60, 20, 0.2);
  transition: background-color 180ms ease, transform 140ms ease, box-shadow 180ms ease;
}
.portal-submit-btn:hover:not(:disabled) {
  background: #0e743b;
  box-shadow: 0 10px 22px rgba(2, 60, 20, 0.26);
}
.portal-submit-btn:active:not(:disabled) {
  transform: scale(0.985);
}
.portal-submit-btn:disabled {
  opacity: 0.6;
  cursor: not-allowed;
}

/* AuthShell single-card pages (reset-password / restricted sign-up) */
.portal-form-stage {
  width: 100%;
  max-width: 410px;
}
.portal-form-card {
  width: 100%;
  background: rgba(255, 255, 255, 0.95);
  backdrop-filter: blur(20px);
  -webkit-backdrop-filter: blur(20px);
  border: 1px solid rgba(255, 255, 255, 0.55);
  border-radius: 26px;
  padding: clamp(26px, 4vw, 34px);
  box-shadow: 0 28px 64px rgba(0, 0, 0, 0.42), 0 1px 2px rgba(0, 0, 0, 0.16);
  box-sizing: border-box;
}
.portal-form-card .field {
  margin-bottom: 15px;
}
.portal-form-card .field label {
  display: block;
  font-size: 0.82rem;
  font-weight: 700;
  color: #023c14;
  margin-bottom: 6px;
}
.portal-form-card .field input {
  width: 100%;
  height: 46px;
  padding: 0 14px;
  border: 1.5px solid rgba(2, 60, 20, 0.16);
  border-radius: 12px;
  font-size: 0.93rem;
  font-family: inherit;
  color: #0b1a10;
  background: #ffffff;
  box-sizing: border-box;
}
.portal-form-card .field input:focus {
  border-color: #0e743b;
  box-shadow: 0 0 0 4px rgba(14, 116, 59, 0.14);
  outline: none;
}
.portal-form-card .btn.btn-lg {
  width: 100%;
  height: 48px;
  border: none;
  border-radius: 12px;
  background: #023c14;
  color: #ffffff;
  font-weight: 700;
  font-size: 0.94rem;
  cursor: pointer;
}
.portal-form-card .btn.btn-lg:hover:not(:disabled) {
  background: #0e743b;
}
.portal-form-header {
  display: flex;
  flex-direction: column;
  align-items: center;
  text-align: center;
  margin-bottom: 20px;
}
.portal-form-header h2 {
  margin: 0 0 6px;
  font-size: 1.35rem;
  font-weight: 800;
  letter-spacing: -0.03em;
  color: #023c14;
}

@keyframes portalCardIn {
  from {
    opacity: 0;
    transform: translateY(8px);
  }
  to {
    opacity: 1;
    transform: translateY(0);
  }
}

@media (max-width: 780px) {
  .portal-card-grid {
    grid-template-columns: 1fr;
    max-width: 400px;
  }
  .portal-role-card {
    min-height: 172px;
    padding: 24px 20px;
  }
  .portal-brand-rule {
    width: 24px;
  }
  .portal-univ-title {
    letter-spacing: 0.1em;
  }
}
`;

export function PortalStyles() {
  return <style dangerouslySetInnerHTML={{ __html: PORTAL_STYLES_CSS }} />;
}
