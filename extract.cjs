const fs = require('fs');

const content = fs.readFileSync('../XRP_FE/src/screens/terms/TermsConditionsScreen.tsx', 'utf8');

const extractObject = (name) => {
    const regex = new RegExp(`const ${name}:.*?({[\\s\\S]*?});`, 'm');
    const match = content.match(regex);
    if (!match) return null;
    let objStr = match[1];
    return objStr;
};

const TERMS_CONTENT = extractObject('TERMS_CONTENT');
const PRIVACY_CONTENT = extractObject('PRIVACY_CONTENT');
const PAYMENTS_CONTENT = extractObject('PAYMENTS_CONTENT');

const output = `
export const TERMS_AND_CONDITIONS_DATA = [
  { id: 'terms', label: 'Terms & Conditions', ...${TERMS_CONTENT} },
  { id: 'privacy', label: 'Privacy Policy', ...${PRIVACY_CONTENT} },
  { id: 'payments', label: 'Payments', ...${PAYMENTS_CONTENT} }
];
`;

fs.writeFileSync('src/services/termsData.js', output);
console.log('Extraction complete');
