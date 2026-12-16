/**
 * Synthetic NAAC Evidence Training Dataset Generator (Appendix C)
 *
 * Deterministically expands seed patterns across all 10 NAAC evidence document
 * classes for Don Bosco College, Mampetta, Kozhikode into >= 45 labelled samples
 * per class (450+ total) using Appendix B college entities, realistic institutional
 * headers, Indian date formats, ~15% OCR noise/typos/linebreaks, ~5% short stubs
 * (<15 words), transliterated Malayalam terms, and realistic cross-class overlap.
 *
 * Every generated record is tagged { source: "synthetic" } with a fixed-seed
 * stratified 80/20 train/test split.
 */

import {
  EVIDENCE_DOCUMENT_CLASSES,
  type EvidenceDocumentClass,
  type TrainingSample,
} from '@/lib/types';
import {
  DEFAULT_DEPARTMENTS,
  DEFAULT_ORGANISATIONS,
  DEFAULT_VENUES,
} from '@/lib/seed-data';
import { createSeededRng, seededInt, seededPick, seededShuffle } from './rng';

const COLLEGE_PEOPLE = [
  'Dr. Anitha Joseph',
  'Dr. Suresh Kumar',
  'Fr. Thomas Mathew',
  'Prof. Rahul Menon',
  'Ms. Fathima Nasrin',
  'Mr. Arjun Das',
  'Dr. Reshma P',
  'Prof. Meera Nair',
  'Dr. Biju Sebastian',
  'Ms. Divya Krishnan',
];

const EXTERNAL_SPEAKERS = [
  'Dr. K. Rajeev (University of Calicut)',
  'Mr. Nithin Varghese (UL CyberPark Kozhikode)',
  'Dr. Sreedevi Menon (NIT Calicut)',
  'Adv. Manoj Kumar (Kozhikode Bar Council)',
  'Ms. Aparna Das (Kerala Startup Mission)',
  'Mr. Ashwin Prakash (TCS Kochi)',
];

const EVENT_TOPICS = [
  'Annual Arts Festival Kalolsavam',
  'National Science Day Symposium',
  'Environmental Sustainability Conclave',
  'Inter-Collegiate Commerce Fest',
  'Anti-Drug Awareness Campaign',
  'Independence Day Commemoration',
  'Alumni Homecoming Meet',
  'Digital Literacy Outreach Drive',
  'Women Empowerment Conclave',
  'Kerala Piravi Cultural Programme',
];

const WORKSHOP_TOPICS = [
  'Python Data Analytics and Visualisation',
  'Outcome Based Education and CO-PO Mapping',
  'GST Filing and TallyPrime Accounting',
  'Research Methodology and Latex Typesetting',
  'Full-Stack Web Engineering with TypeScript',
  'Academic Writing and Scopus Publishing',
  'Entrepreneurship and Startup Pitching',
  'Cyber Security and Ethical Hacking',
  'Mobile Photography and Media Production',
  'Financial Modelling in Spreadsheets',
];

const ACTIVITY_TOPICS = [
  'NSS Seven-Day Special Rural Camp at Mampetta',
  'Blood Donation Camp with Govt Medical College Kozhikode',
  'Plastic-Free Campus and Miyawaki Tree Plantation Drive',
  'Flood Relief and Community Hygiene Survey',
  'Palliative Care Volunteer Visit',
  'Campus Solar Energy and Water Conservation Audit',
  'NCC Cadets Traffic Awareness Rally',
  'Panchayath Literacy and Digital Banking Helpdesk',
];

const ACHIEVEMENT_TOPICS = [
  'First Prize in University of Calicut Inter-Zone Debate',
  'Gold Medal in Calicut University Inter-Collegiate Athletics',
  'Best Paper Award at National Commerce Seminar',
  'UGC-NET Qualification in Computer Science',
  'First Rank in B.Com Finance University Examinations',
  'Best NSS Volunteer District Recognition Kozhikode',
  'Winner of Kerala Startup Mission Hackathon',
  'Selection to South Zone University Football Team',
];

const DATE_FORMATS = [
  (d: number, m: number, y: number) => `${String(d).padStart(2, '0')}/${String(m).padStart(2, '0')}/${y}`,
  (d: number, m: number, y: number) => `${String(d).padStart(2, '0')}-${String(m).padStart(2, '0')}-${y}`,
  (d: number, m: number, y: number) => {
    const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
    return `${d} ${months[m - 1]} ${y}`;
  },
  (d: number, m: number, y: number) => {
    const months = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
    const suffix = d === 1 || d === 21 ? 'st' : d === 2 || d === 22 ? 'nd' : d === 3 || d === 23 ? 'rd' : 'th';
    return `${d}${suffix} ${months[m - 1]} ${y}`;
  },
  (d: number, m: number, y: number) => `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`,
];

function randomIndianDate(rng: () => number): string {
  const day = seededInt(rng, 1, 28);
  const month = seededInt(rng, 1, 12);
  const year = seededPick(rng, [2024, 2025, 2026]);
  return seededPick(rng, DATE_FORMATS)(day, month, year);
}

/**
 * Inject realistic OCR noise (~15% of samples): uppercase header glitches,
 * stray newlines, minor character substitutions (rn/m, 0/O, l/1).
 */
function applyOcrNoise(text: string, rng: () => number): string {
  let noisy = text
    .replace(/Don Bosco/g, rng() > 0.5 ? 'DON B0SCO' : 'Don  Bosco')
    .replace(/Department/g, rng() > 0.5 ? 'Departrnent' : 'DEPT.')
    .replace(/\. /g, rng() > 0.5 ? '.\n' : '.  ');
  if (rng() > 0.5) {
    noisy = noisy.replace(/participants/gi, 'partic1pants').replace(/report/gi, 'rep0rt');
  }
  return `[OCR SCAN]\n${noisy}`;
}

function buildClassText(
  label: EvidenceDocumentClass,
  index: number,
  rng: () => number
): string {
  const dept = seededPick(rng, DEFAULT_DEPARTMENTS);
  const venue = seededPick(rng, DEFAULT_VENUES);
  const org = seededPick(rng, DEFAULT_ORGANISATIONS);
  const person1 = seededPick(rng, COLLEGE_PEOPLE);
  const person2 = seededPick(rng, COLLEGE_PEOPLE);
  const speaker = seededPick(rng, EXTERNAL_SPEAKERS);
  const dateStr = randomIndianDate(rng);
  const count = seededInt(rng, 32, 240);
  const header =
    rng() > 0.25
      ? `DON BOSCO COLLEGE, MAMPETTA, KOZHIKODE - ${dept}\n`
      : `Don Bosco College Mampetta (Affiliated to University of Calicut)\n`;

  // ~5% very short stubs (<15 words) to match real noisy repository uploads
  const isStub = index % 20 === 19;

  let body = '';
  switch (label) {
    case 'event_report': {
      const topic = seededPick(rng, EVENT_TOPICS);
      if (isStub) {
        body = `Event Report: ${topic} conducted at ${venue} on ${dateStr} by ${dept}.`;
      } else {
        const malayalamNote =
          index % 7 === 0 ? ' Pariposhanam and cultural inaugural address delivered.' : '';
        body = `${header}EVENT REPORT: ${topic}\nDate: ${dateStr} | Venue: ${venue}\nOrganised by ${dept} with ${count} students and faculty attending. Inaugural address was delivered by ${person1}, Principal/Coordinator, followed by keynote remarks from ${speaker}. The event featured cultural showcases, keynote reflections, and vote of thanks proposed by ${person2}.${malayalamNote} Outcome: Enhanced campus community engagement and institutional visibility.`;
      }
      break;
    }

    case 'workshop_report': {
      const topic = seededPick(rng, WORKSHOP_TOPICS);
      if (isStub) {
        body = `Workshop Report on ${topic} held at ${venue} on ${dateStr}.`;
      } else {
        body = `${header}WORKSHOP / SEMINAR REPORT: Hands-on Training on ${topic}\nDate: ${dateStr} | Venue: ${venue} | Resource Person: ${speaker}\n${dept} organised a practical skill-development workshop attended by ${count} participants. Technical sessions covered live demonstrations, lab exercises, Q&A mentoring, and hands-on case studies coordinated by ${person1}. Pre- and post-session skill assessments confirmed measurable learning outcomes. Certificates were distributed at the valedictory session.`;
      }
      break;
    }

    case 'certificate': {
      const topic = seededPick(rng, [...WORKSHOP_TOPICS, ...ACHIEVEMENT_TOPICS]);
      if (isStub) {
        body = `Certificate of Participation awarded to ${person2} for ${topic} on ${dateStr}.`;
      } else {
        body = `CERTIFICATE OF ${seededPick(rng, ['PARTICIPATION', 'APPRECIATION', 'MERIT', 'COMPLETION'])}\nThis is to certify that ${person2} of ${dept}, Don Bosco College, Mampetta, Kozhikode has successfully completed / participated in "${topic}" organised in association with ${org} on ${dateStr}. Certificate No: DBC/CERT/${2025}/${100 + index}. Signed by ${person1}, Principal & IQAC Coordinator.`;
      }
      break;
    }

    case 'circular_notice': {
      const topic = seededPick(rng, [...EVENT_TOPICS, ...WORKSHOP_TOPICS]);
      if (isStub) {
        body = `Notice / Ariyippu: All students attend ${topic} at ${venue} on ${dateStr}.`;
      } else {
        const mal = index % 5 === 0 ? ' (Ariyippu / Official College Circular)' : '';
        body = `${header}OFFICIAL CIRCULAR / NOTICE${mal}\nRef: DBC/CIR/${2025}/${200 + index} | Date: ${dateStr}\nAll Heads of Departments, faculty members, and students of ${dept} are hereby informed that "${topic}" is scheduled on ${dateStr} at ${venue} from 10:00 AM onwards. Attendance is mandatory and class tutors must submit attendance registers to the office. Issued by ${person1}, Principal, Don Bosco College, Mampetta.`;
      }
      break;
    }

    case 'mou': {
      if (isStub) {
        body = `Memorandum of Understanding signed between Don Bosco College Mampetta and ${org} on ${dateStr}.`;
      } else {
        const years = seededPick(rng, [3, 5]);
        body = `MEMORANDUM OF UNDERSTANDING (MoU)\nBetween Don Bosco College, Mampetta, Kozhikode (represented by ${person1}) and ${org}\nEffective Date: ${dateStr} | Validity: ${years} Years\nPurpose: Academic collaboration, student internships, faculty exchange, joint workshops, industry projects, and placement support for ${dept}. Both institutions agree to review collaborative activities annually through IQAC and maintain joint records without financial liability unless mutually agreed in writing. Witnessed by ${person2}.`;
      }
      break;
    }

    case 'meeting_minutes': {
      const committee = seededPick(rng, ['IQAC Core Committee', 'Academic Council', 'Department Staff Council', 'Anti-Ragging Committee', 'Examination Monitoring Cell']);
      if (isStub) {
        body = `Minutes of ${committee} yogam meeting held on ${dateStr} at ${venue}.`;
      } else {
        const mal = index % 6 === 0 ? ' (Yogam proceedings recorded)' : '';
        body = `${header}MINUTES OF THE MEETING - ${committee}${mal}\nDate: ${dateStr} | Venue: ${venue} | Chaired by: ${person1}\nMembers Present: ${person1}, ${person2}, and representatives of ${dept}.\nAgenda Items:\n1. Review of previous minutes and action taken report.\n2. Verification of NAAC criteria evidence registers and academic calendar compliance.\n3. Resolutions: Resolved to digitise departmental attendance, complete mentoring logs by month-end, and conduct an internal academic audit.\nMeeting concluded with vote of thanks.`;
      }
      break;
    }

    case 'activity_report': {
      const topic = seededPick(rng, ACTIVITY_TOPICS);
      if (isStub) {
        body = `Activity Report: ${topic} conducted on ${dateStr} with ${count} volunteers.`;
      } else {
        body = `${header}EXTENSION & CO-CURRICULAR ACTIVITY REPORT\nProgramme: ${topic}\nDate: ${dateStr} | Location: ${venue} / Mampetta Panchayath | Coordinating Unit: ${dept}\nA total of ${count} student volunteers led by ${person1} and ${person2} actively participated in field outreach, community awareness, and service tasks in partnership with ${org}. Geo-tagged photographs, volunteer attendance sheet, and community impact feedback were documented for NAAC Criterion 3 extension records.`;
      }
      break;
    }

    case 'achievement_report': {
      const topic = seededPick(rng, ACHIEVEMENT_TOPICS);
      if (isStub) {
        body = `Achievement Report: ${topic} won by ${dept} students on ${dateStr}.`;
      } else {
        body = `${header}STUDENT / FACULTY ACHIEVEMENT REPORT\nRecognition: ${topic}\nDate: ${dateStr} | Department: ${dept} | Mentor: ${person1}\nWe proudly record that students and faculty from ${dept} secured top honours and medals in "${topic}" hosted by ${org}. Merit certificates, trophy photographs, and university rank notification copies are enclosed. The Principal ${person2} congratulated the achievers during the morning assembly.`;
      }
      break;
    }

    case 'feedback_form': {
      const respondent = seededPick(rng, ['Students', 'Alumni', 'Employers', 'Parents', 'Faculty']);
      const tone = seededPick(rng, [
        'Overall curriculum relevance is very good and faculty mentoring is helpful, though lab computers need faster upgrades.',
        'Excellent practical exposure during value-added courses; however, library digital journal access was slightly slow.',
        'Satisfactory syllabus coverage and supportive teachers, but canteen hygiene and Wi-Fi coverage need improvement.',
        'Very informative workshop sessions and clear assessment rubrics; students appreciated industry interaction.',
      ]);
      if (isStub) {
        body = `Stakeholder Feedback Form summary for ${dept} (${count} responses) dated ${dateStr}.`;
      } else {
        body = `${header}STAKEHOLDER FEEDBACK FORM & ANALYSIS (${respondent})\nDepartment: ${dept} | Academic Year: 2025-26 | Date: ${dateStr} | Responses Collected: ${count}\nRating Scale (1-5): Syllabus Relevance 4.3, Teaching Quality 4.5, Infrastructure & Lab Facilities 3.9, Mentoring Support 4.4.\nQualitative Comments: ${tone}\nCompiled by ${person1} for IQAC Action Taken Report.`;
      }
      break;
    }

    case 'other':
    default: {
      const misc = seededPick(rng, [
        `Library Accession & Book Purchase Invoice Register for ${dept}, vendor invoice no INV-${300 + index}, amount Rs. 48,500 verified by ${person1}.`,
        `College Bus Route Schedule and Hostel Mess Menu for Semester II at Don Bosco College Mampetta, effective ${dateStr}.`,
        `Campus Electrical Maintenance Log & Generator Fuel Stock Ledger maintained at Administrative Office on ${dateStr}.`,
        `Stock Verification Register of Laboratory Glassware and Furniture Inventory checked by ${person2} on ${dateStr}.`,
      ]);
      if (isStub) {
        body = `Miscellaneous administrative log and purchase register dated ${dateStr}.`;
      } else {
        body = `${header}ADMINISTRATIVE / SUPPORTING RECORD\nDate: ${dateStr} | Ref: DBC/ADM/${400 + index}\n${misc} Filed for routine institutional reference.`;
      }
      break;
    }
  }

  // ~15% OCR noise injection on non-stub documents
  if (!isStub && rng() < 0.15) {
    body = applyOcrNoise(body, rng);
  }

  return body;
}

/**
 * Generates a fixed-seed synthetic NAAC dataset with `perClass` samples per class
 * (default 45 -> 450 total) and a deterministic stratified 80/20 train/test split.
 */
export function generateSyntheticTrainingDataset(
  perClass = 45,
  seed = 202604
): TrainingSample[] {
  const rng = createSeededRng(seed);
  const samples: TrainingSample[] = [];
  const trainCount = Math.floor(perClass * 0.8);

  for (const label of EVIDENCE_DOCUMENT_CLASSES) {
    const classSamples: TrainingSample[] = [];
    for (let i = 0; i < perClass; i++) {
      classSamples.push({
        id: `syn-${label}-${String(i + 1).padStart(3, '0')}`,
        label,
        text: buildClassText(label, i, rng),
        source: 'synthetic',
        split: 'train',
      });
    }
    // Deterministic 80/20 split per class
    const shuffled = seededShuffle(classSamples, rng);
    shuffled.forEach((sample, idx) => {
      sample.split = idx < trainCount ? 'train' : 'test';
      samples.push(sample);
    });
  }

  return samples;
}
