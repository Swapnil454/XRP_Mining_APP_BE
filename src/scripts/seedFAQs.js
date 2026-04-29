import { connectDatabase } from "../config/database.js";
import GlobalSetting from "../models/globalSetting.model.js";

const FAQ_ITEMS = [
  {
    id: "1",
    category: "General Questions",
    question: "Can I withdraw my XRP rewards?",
    answer:
      "Yes. When withdrawals are enabled for your account, you can submit a withdrawal request and send rewards to your registered wallet address after review.",
  },
  {
    id: "2",
    category: "General Questions",
    question: "What happens if I miss a daily mining session?",
    answer:
      "You can start mining again on the next cycle. Missing a day may break your streak, so daily participation is the best way to keep streak-based bonuses active.",
  },
  {
    id: "3",
    category: "General Questions",
    question: "Can I upgrade my mining power later?",
    answer:
      "Yes. Upgrades can be purchased later based on availability in the app. Once activated, the improved mining power applies to future earning cycles.",
  },
  {
    id: "4",
    category: "Account & Billing",
    question: "How do I connect a wallet for withdrawals?",
    answer:
      "Open your wallet section, add your XRP wallet address, and confirm the details carefully. Approved withdrawals will be processed to the saved address.",
  },
  {
    id: "5",
    category: "Technical Support",
    question: "I requested a withdrawal but it still shows pending. When will I get it?",
    answer:
      "Pending requests usually stay in review until the next processing window. Once approved by the system or admin team, the transfer status updates automatically inside the app.",
  },
  {
    id: "6",
    category: "General Questions",
    question: "How does the referral system work?",
    answer:
      "Share your referral code with new users. When they register successfully using your code and meet the app rules, both accounts can receive referral benefits.",
  },
  {
    id: "7",
    category: "Account & Billing",
    question: "I purchased a mining plan, but it is not showing yet. Why?",
    answer:
      "Some purchases need verification before they appear on the account. Processing may take some time, and the plan will show in the app once approval is complete.",
  },
  {
    id: "8",
    category: "Technical Support",
    question: "Who should I contact if my account has a problem?",
    answer:
      "Use the Connect Us or Report option from the dashboard menu and include clear details about the issue. That helps the support team investigate faster.",
  },
];

const runSeed = async () => {
  try {
    console.log("Connecting to database...");
    await connectDatabase();

    console.log("Seeding FAQS to GlobalSettings...");
    
    // Upsert the FAQS document
    let setting = await GlobalSetting.findOne({ type: "FAQS" });
    if (!setting) {
      setting = new GlobalSetting({ type: "FAQS" });
    }
    
    setting.faqs = FAQ_ITEMS;
    const result = await setting.save();

    console.log("Seed successful!", result);
    process.exit(0);
  } catch (error) {
    console.error("Seed failed:", error);
    process.exit(1);
  }
};

runSeed();
