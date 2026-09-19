<!-- OPERATIONAL NOTE (delete before hosting): host this page at a public HTTPS
URL, then set PRIVACY_POLICY_URL and SUPPORT_EMAIL in mobile/src/legal.ts.
Apple rejects apps whose legal links 404. Data claims in this policy are
sourced from docs/DATA_INVENTORY.md — keep both in sync when the schema changes. -->

# Privacy Policy — Ticket

*Effective Date: September 18, 2026*
*Governing Law: State of Texas, United States*

## 1. Overview
Ticket ("we," "our," or "us") respects your privacy. This Privacy Policy details how we collect, use, and protect your information when you use the Ticket mobile application and related services. By using Ticket, you agree to the practices described in this policy.

## 2. Information We Collect
We collect information that is strictly necessary to provide our functional fitness journaling, wearable synchronization, and coaching features:
* **Account Information:** Email address, hashed credentials, display name, and optional profile data provided during signup.
* **Health & Wearable Telemetry:** Data synced from authorized third-party integrations (such as Whoop and Garmin) or native device health platforms (Apple Health and Google Health Connect), including sleep performance, recovery percentages, stress indicators, heart rate metrics, and workout logs.
* **Fitness & Nutrition Logs:** User-generated logs, text reflections, voice notes, images, and parsed MyFitnessPal macro screenshots processed to track your daily goals and workout progression.
* **Coaching & Moderation Data:** Connection links with coaches, shared private notes, account blocks, and safety reports submitted through our moderation workflows.

## 3. How Data is Processed and Stored
* **Text Logs:** Text entries are processed primarily on-device via a quantized Llama model, ensuring your text data remains private and local to your device.
* **Media & Cloud Transit:** Voice and image inputs (including macro screenshots) are transmitted securely to trusted cloud processors (such as hosted Gemini APIs) solely for real-time transcription and vision parsing; we do not store raw media files post-parsing.
* **Database & Persistence:** Structured records, user profiles, and encrypted tokens are stored securely in a PostgreSQL database under strict row-level security (RLS).

## 4. Texas Data Privacy and Security Act (TDPSA) Rights
If you are a resident of Texas, the Texas Data Privacy and Security Act provides you with specific rights regarding your personal data:
* **Right to Access:** Confirm whether we are processing your personal data and access that data.
* **Right to Correct:** Request correction of inaccuracies in your personal data.
* **Right to Delete:** Request deletion of personal data provided by or obtained about you.
* **Right to Portability:** Obtain a copy of your personal data in a portable and readily usable format.
* **Appeals:** If we decline to take action on a consumer rights request, you may submit an appeal by contacting us. If your appeal is denied, you may contact the Texas Attorney General.

To exercise these rights, or to initiate an immediate and permanent account deletion directly from your app settings (satisfying Apple App Store and Google Play standards), navigate to your **Account Settings** within the app.

## 5. Contact Information
For privacy questions, legal requests, or support inquiries, please contact us at:
**Support Email:** [INSERT SUPPORT EMAIL AT LAUNCH]
*(Placeholder active prior to public release)*
