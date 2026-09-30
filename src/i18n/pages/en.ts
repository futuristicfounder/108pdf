import type { PagesCopy } from './types';

/*
 * Long-form pages. `html` fields are trusted markup written here; {placeholders} are filled by the page
 * ({n} = number of free tools, {pricing} / {exams} / {contact} = localised links).
 */
const pages: PagesCopy = {
  about: {
    title: 'About 108pdf: Private, Fast, Free Online File Tools',
    description: '108pdf builds free PDF and image tools that run entirely in your browser, so your documents and photos never leave your device. Fast, private, no sign-up ever.',
    h1: 'About 108pdf',
    html: `<p>108pdf is a set of {n} free tools for the small file jobs that eat up your day: getting a photo under 50KB for an exam form, merging certificates into one PDF, or turning a screenshot into a JPG.</p>
<h2>Why we built it</h2>
<p>Most online tools upload your files to a server, make you wait in a queue, and then ask you to trust that the files are deleted. Many of those files are ID cards, mark sheets and signatures. We think that is the wrong default.</p>
<p>108pdf does the work inside your browser instead. Your device already has the power to compress, resize and merge files, so we use it. The result is faster, and there is nothing on our side to leak.</p>
<h2>What stays free</h2>
<p>Every tool that runs in your browser is free, with no sign-up, no watermark and no daily limit. A small set of heavy tools, like PDF to Word and OCR, need servers and will be part of <a href="{pricing}">108pdf Pro</a>.</p>
<h2>Made for forms</h2>
<p>We pay special attention to Indian exam and government portals. Our <a href="{exams}">exam photo tools</a> are preset with the size, dimension and format rules for SSC, UPSC, IBPS, SBI, NEET, JEE, CUET and PAN, and check the result before you download.</p>`,
  },
  privacy: {
    title: 'Privacy Policy: Your Files Never Leave Your Device | 108pdf',
    description: 'How 108pdf handles your data: files are processed in your browser and never uploaded to our servers. No accounts, no tracking of your files. Read the details.',
    h1: 'Privacy policy',
    updated: '29 September 2026',
    html: `<p><strong>The short version:</strong> the files you open in 108pdf tools are processed by your own browser on your own device. They are not uploaded to 108pdf servers.</p>
<h2>Files you process</h2>
<p>When you add a PDF or image to a free tool, the file is read into your browser's memory, processed there, and offered back to you as a download. We do not receive, store or see these files. Closing the tab clears them.</p>
<h2>Data stored on your device</h2>
<ul>
<li>Your colour theme choice, favourite tools and recently used tools are saved in your browser's local storage so the site remembers them. You can clear them at any time by clearing site data.</li>
<li>If you drop a file on the home page and choose a tool, the file is passed to that tool through your browser's IndexedDB and deleted as soon as the tool opens it.</li>
</ul>
<h2>Analytics and logs</h2>
<p>Our hosting provider keeps standard server logs, such as IP address, browser type and pages requested, for security and reliability. We also use Google Analytics to count visits and see which pages are popular. It receives page views, approximate location and device and browser details, and sets cookies to do so. It never receives your files or their contents, because those stay in your browser. You can block it with a browser extension or by disabling cookies.</p>
<h2>Pro (upcoming)</h2>
<p>Some future Pro tools will need to upload a file to our servers. Those tools will say so clearly before you add a file, and files will be deleted automatically after processing.</p>
<h2>Contact</h2>
<p>Questions about privacy? <a href="{contact}">Contact us</a>.</p>`,
  },
  terms: {
    title: 'Terms of Use: 108pdf Free PDF & Image Tools | 108pdf',
    description: "The terms for using 108pdf's free online PDF, image and exam photo tools: what you may do, what we promise, and how files stay on your device. Plain English.",
    h1: 'Terms of use',
    updated: '29 September 2026',
    html: `<p>By using 108pdf.com you agree to these terms. If you do not agree, please do not use the site.</p>
<h2>Using the tools</h2>
<p>You may use the free tools for personal and commercial work. You are responsible for the files you process and for having the right to use them.</p>
<h2>Exam and ID presets</h2>
<p>Our presets follow the published requirements we know of, but exam bodies and government portals change their rules. Always check the latest official notification before you submit. 108pdf is not affiliated with SSC, UPSC, IBPS, SBI, NTA, the Income Tax Department or any other body named on this site.</p>
<h2>No warranty</h2>
<p>The tools are provided as they are. We work hard to make them accurate, but we cannot guarantee that every output will be accepted by every website or will be free of errors. Keep a copy of your original files.</p>
<h2>Changes</h2>
<p>We may update these terms. The date at the top shows the latest version.</p>`,
  },
  contact: {
    title: 'Contact Us: Report a Bug or Suggest a Tool | 108pdf',
    description: 'Report a problem, suggest a new PDF or image tool, or ask about 108pdf Pro. We read every message and usually reply within two working days. Get in touch today.',
    h1: 'Contact us',
    intro: 'Found a bug, need a preset for your exam, or want early access to Pro? Write to us and we usually reply within two working days.',
    detailsH: 'Helpful details to include',
    details: ['The tool you used and the page link', 'Your browser and device, for example Chrome on Android', 'For exam presets: the exam name and a link to the official notification'],
    note: 'Please do not email us your documents. Our tools never need them.',
    why: 'Every message is read by a real person, not a bot. Bug reports get fixed first, popular tool requests go on the build list, and new exam presets are added as soon as we can check the official notification. The more detail you send, the faster we can help. You will never be asked to upload a file, pay, or share a password, and we will never sell or share your email address.',
  },
};

export default pages;
