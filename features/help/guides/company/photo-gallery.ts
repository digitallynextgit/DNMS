import { Images } from "lucide-react"
import { PERMISSIONS } from "@/lib/constants"
import type { HelpGuide } from "../../types"

export const photoGalleryGuide: HelpGuide = {
  slug: "photo-gallery",
  group: "company",
  icon: Images,
  href: "/gallery",
  title: { en: "Photo Gallery", hi: "फोटो गैलरी (Photo Gallery)" },
  summary: {
    en: "See photos and videos from team events, download the ones you like, and add your own.",
    hi: "टीम इवेंट्स की फोटो और वीडियो देखें, पसंद की फोटो डाउनलोड करें, और अपनी फोटो भी जोड़ें।",
  },
  keywords: [
    "gallery",
    "photo",
    "picture",
    "video",
    "album",
    "event",
    "celebration",
    "upload",
    "download",
    "google drive",
    "drive",
    "import",
    "फोटो",
    "तस्वीर",
    "वीडियो",
    "एल्बम",
    "गैलरी",
    "ड्राइव",
    "इम्पोर्ट",
  ],
  sections: [
    {
      id: "browse",
      title: { en: "Browse the albums", hi: "एल्बम देखें" },
      intro: {
        en: "Photos and videos are kept in albums, one for each event - an outing, a festival, a launch party.",
        hi: "फोटो और वीडियो एल्बम में रखे जाते हैं, हर इवेंट का एक एल्बम - जैसे कोई आउटिंग, त्योहार या लॉन्च पार्टी।",
      },
      steps: [
        {
          text: {
            en: "Click Photo Gallery in the sidebar. The numbers at the top show how many albums, photos and videos there are, and how many files were added this week.",
            hi: "साइडबार में Photo Gallery पर क्लिक करें। ऊपर के नंबर बताते हैं कि कितने एल्बम, फोटो और वीडियो हैं, और इस हफ्ते कितनी फाइलें जोड़ी गईं।",
          },
        },
        {
          text: {
            en: "Looking for an event? Type its name in Search albums (1). You can also show only albums With photos or With videos, and change the order - for example Newest first or Name (A-Z).",
            hi: "कोई इवेंट ढूँढ रहे हैं? Search albums (1) में उसका नाम टाइप करें। आप सिर्फ With photos या With videos वाले एल्बम भी देख सकते हैं, और क्रम बदल सकते हैं - जैसे Newest first या Name (A-Z)।",
          },
          shot: {
            id: "photo-gallery-albums",
            as: "employee",
            path: "/gallery",
            highlight: [
              { placeholder: "Search albums" },
              { text: "Team Outing - Lonavala", exact: true },
            ],
          },
        },
        {
          text: {
            en: "Click an album's picture or name (2) to open it. Under the name you see the event date and how many photos and videos it has.",
            hi: "एल्बम खोलने के लिए उसकी फोटो या नाम (2) पर क्लिक करें। नाम के नीचे इवेंट की तारीख और उसमें कितनी फोटो और वीडियो हैं, ये दिखता है।",
          },
        },
      ],
      tips: [
        {
          en: "A few recent albums also appear in the Photo Gallery card on your Dashboard.",
          hi: "कुछ हाल के एल्बम आपके Dashboard पर Photo Gallery कार्ड में भी दिखते हैं।",
        },
      ],
    },
    {
      id: "view",
      title: { en: "View and download photos", hi: "फोटो देखें और डाउनलोड करें" },
      steps: [
        {
          text: {
            en: "Inside an album, click any photo to see it full screen. A video has a small play sign in its corner - click it and it plays full screen.",
            hi: "एल्बम के अंदर किसी भी फोटो पर क्लिक करें, वो पूरी स्क्रीन पर खुल जाएगी। वीडियो के कोने में छोटा सा play का निशान होता है - उस पर क्लिक करें, वीडियो पूरी स्क्रीन पर चलने लगेगा।",
          },
        },
        {
          text: {
            en: "To save a photo or video, point your mouse at it and click the download button (1) in its corner. In the full-screen view, the download button is at the top right, next to the close button.",
            hi: "फोटो या वीडियो सेव करने के लिए उस पर माउस ले जाएँ और कोने में डाउनलोड बटन (1) पर क्लिक करें। पूरी स्क्रीन वाले व्यू में, डाउनलोड बटन ऊपर दाईं ओर, बंद करने वाले बटन के पास होता है।",
          },
          shot: {
            id: "photo-gallery-download",
            as: "employee",
            path: "/gallery/team-outing-lonavala",
            actions: [{ hover: { role: "link", name: "Download", nth: 0 } }],
            highlight: [{ role: "link", name: "Download", nth: 0 }],
          },
        },
        {
          text: {
            en: "To close the full-screen view, click the close button at the top right, or click anywhere outside the picture.",
            hi: "पूरी स्क्रीन वाला व्यू बंद करने के लिए ऊपर दाईं ओर बंद करने वाले बटन पर क्लिक करें, या फोटो के बाहर कहीं भी क्लिक करें।",
          },
        },
      ],
    },
    {
      id: "upload",
      title: { en: "Add your photos and videos", hi: "अपनी फोटो और वीडियो जोड़ें" },
      intro: {
        en: "Anyone can add photos to any album - the people at the event usually have the best pictures.",
        hi: "कोई भी किसी भी एल्बम में फोटो जोड़ सकता है - इवेंट में मौजूद लोगों के पास ही अक्सर सबसे अच्छी फोटो होती हैं।",
      },
      steps: [
        {
          text: {
            en: "Open the album and click Add photos or videos (1) at the top right.",
            hi: "एल्बम खोलें और ऊपर दाईं ओर Add photos or videos (1) पर क्लिक करें।",
          },
          shot: {
            id: "photo-gallery-upload",
            as: "employee",
            path: "/gallery/team-outing-lonavala",
            highlight: [{ role: "button", name: "Add photos or videos" }],
          },
        },
        {
          text: {
            en: "Pick the files on your computer or phone. You can select many at once. When they are in, a message tells you how many files were added.",
            hi: "अपने कंप्यूटर या फोन से फाइलें चुनें। एक साथ कई फाइलें चुन सकते हैं। अपलोड होने के बाद एक मैसेज बताता है कि कितनी फाइलें जुड़ीं।",
          },
        },
      ],
      tips: [
        {
          en: "Photos can be JPG, PNG, WEBP or GIF, up to 15 MB each. Videos can be MP4, WEBM or MOV, up to 200 MB each. Big photos are resized for you.",
          hi: "फोटो JPG, PNG, WEBP या GIF हो सकती हैं, हर फोटो ज़्यादा से ज़्यादा 15 MB की। वीडियो MP4, WEBM या MOV हो सकते हैं, हर वीडियो ज़्यादा से ज़्यादा 200 MB का। बड़ी फोटो अपने आप छोटी कर दी जाती हैं।",
        },
        {
          en: "If a file is skipped, a red message names it and says why - for example, it is too big or not a photo or video.",
          hi: "अगर कोई फाइल छूट जाती है, तो लाल मैसेज में उसका नाम और वजह दिखती है - जैसे फाइल बहुत बड़ी है या वो फोटो/वीडियो नहीं है।",
        },
      ],
    },
    {
      id: "new-album",
      title: { en: "Create a new album", hi: "नया एल्बम बनाएँ" },
      intro: {
        en: "No album for your event yet? Anyone can create one.",
        hi: "आपके इवेंट का एल्बम अभी नहीं है? कोई भी नया एल्बम बना सकता है।",
      },
      steps: [
        {
          text: {
            en: "On the Photo Gallery page, click New album at the top right.",
            hi: "Photo Gallery पेज पर, ऊपर दाईं ओर New album पर क्लिक करें।",
          },
        },
        {
          text: {
            en: "Type a Name (1) for the event. If you like, pick the Event date (2) and add a short Description (3). Then click Create (4).",
            hi: "इवेंट का Name (1) लिखें। चाहें तो Event date (2) चुनें और छोटा सा Description (3) लिखें। फिर Create (4) पर क्लिक करें।",
          },
          shot: {
            id: "photo-gallery-new-album",
            as: "employee",
            path: "/gallery",
            actions: [{ click: { role: "button", name: "New album" } }],
            highlight: [
              { role: "textbox", name: "Diwali 2026" },
              { role: "button", name: "Pick a date" },
              { text: "Description", exact: true },
              { role: "button", name: "Create", exact: true },
            ],
            crop: { role: "dialog" },
          },
        },
        {
          text: {
            en: "The new album is empty. Open it and use Add photos or videos to fill it.",
            hi: "नया एल्बम खाली होता है। उसे खोलें और Add photos or videos से फोटो जोड़ें।",
          },
        },
      ],
      tips: [
        {
          en: "Albums are sorted by their event date, so pick the real date of the event - not today's date - if they are old photos.",
          hi: "एल्बम इवेंट की तारीख के हिसाब से लगते हैं, इसलिए पुरानी फोटो हों तो आज की नहीं, इवेंट की असली तारीख चुनें।",
        },
      ],
    },
    {
      id: "import-drive",
      title: {
        en: "For HR: import a Google Drive folder",
        hi: "HR के लिए: Google Drive फोल्डर इम्पोर्ट करें",
      },
      permission: PERMISSIONS.GALLERY_WRITE,
      intro: {
        en: "Are the event photos in a Google Drive folder? Import the whole folder into a new album instead of downloading and uploading them one by one.",
        hi: "इवेंट की फोटो Google Drive के किसी फोल्डर में हैं? उन्हें एक-एक करके डाउनलोड और अपलोड करने के बजाय पूरा फोल्डर एक नए एल्बम में इम्पोर्ट करें।",
      },
      steps: [
        {
          text: {
            en: "Put the photos in one Google Drive folder. Share the folder with the company's Google account shown in the import window (Viewer is enough), or set the folder to Anyone with the link.",
            hi: "फोटो Google Drive के एक फोल्डर में रखें। उस फोल्डर को कंपनी के उस Google अकाउंट के साथ शेयर करें जो इम्पोर्ट विंडो में दिखता है (Viewer काफी है), या फोल्डर को Anyone with the link पर सेट कर दें।",
          },
        },
        {
          text: {
            en: "On the Photo Gallery page, click Import from Google Drive at the top right, next to New album.",
            hi: "Photo Gallery पेज पर, ऊपर दाईं ओर New album के पास Import from Google Drive पर क्लिक करें।",
          },
        },
        {
          text: {
            en: "Paste the folder's link and click Check folder. DNMS shows the folder's name and how many photos it will import.",
            hi: "फोल्डर का लिंक पेस्ट करें और Check folder पर क्लिक करें। DNMS फोल्डर का नाम और कितनी फोटो इम्पोर्ट होंगी, ये दिखाता है।",
          },
        },
        {
          text: {
            en: "If the folder has more folders inside it, turn on Include subfolders to bring in their photos too.",
            hi: "अगर फोल्डर के अंदर और फोल्डर हैं, तो उनकी फोटो भी लाने के लिए Include subfolders चालू करें।",
          },
        },
        {
          text: {
            en: "Check the Album name (it starts as the folder's name), pick the Event date and add a Description if you like. Then click the Import button, for example Import 120 photos.",
            hi: "Album name देख लें (शुरू में ये फोल्डर का नाम होता है), Event date चुनें और चाहें तो Description लिखें। फिर Import बटन पर क्लिक करें, जैसे Import 120 photos।",
          },
        },
        {
          text: {
            en: "The new album opens straight away. A bar at the top shows how far the import has got, and photos appear as they are copied. You can close the page - the import carries on.",
            hi: "नया एल्बम तुरंत खुल जाता है। ऊपर की पट्टी बताती है कि इम्पोर्ट कितना हो गया, और फोटो कॉपी होते ही दिखने लगती हैं। आप पेज बंद कर सकते हैं - इम्पोर्ट चलता रहता है।",
          },
        },
      ],
      tips: [
        {
          en: "Only JPG, PNG, WEBP and GIF photos up to 25 MB each are imported. HEIC (iPhone), RAW and video files are left out - the import window says how many.",
          hi: "सिर्फ JPG, PNG, WEBP और GIF फोटो इम्पोर्ट होती हैं, हर फोटो ज़्यादा से ज़्यादा 25 MB की। HEIC (iPhone), RAW और वीडियो फाइलें छोड़ दी जाती हैं - इम्पोर्ट विंडो बताती है कि कितनी।",
        },
        {
          en: "One import takes up to 2,000 photos, from up to 5 levels of folders inside the one you paste.",
          hi: "एक इम्पोर्ट में ज़्यादा से ज़्यादा 2,000 फोटो आती हैं, और पेस्ट किए गए फोल्डर के अंदर 5 लेवल तक के फोल्डर से।",
        },
        {
          en: "To stop an import, click Stop import on the album. Photos already copied stay in the album.",
          hi: "इम्पोर्ट रोकने के लिए एल्बम पर Stop import पर क्लिक करें। जो फोटो कॉपी हो चुकी हैं, वो एल्बम में रहती हैं।",
        },
        {
          en: "When the import is done, the album says how many photos came in. If some didn't, click the line starting with Show under it to see which files and why.",
          hi: "इम्पोर्ट पूरा होने पर एल्बम बताता है कि कितनी फोटो आईं। अगर कुछ नहीं आईं, तो कौन सी और क्यों, ये देखने के लिए उसके नीचे Show से शुरू होने वाली लाइन पर क्लिक करें।",
        },
      ],
      faq: [
        {
          q: {
            en: "It says DNMS can't open the folder. What do I do?",
            hi: "मैसेज आता है कि DNMS फोल्डर नहीं खोल सकता। क्या करूँ?",
          },
          a: {
            en: "The folder is not shared with the company's Google account. Open the folder in Drive, click Share and add the account named in the import window as a Viewer, or set General access to Anyone with the link. Then click Check folder again.",
            hi: "फोल्डर कंपनी के Google अकाउंट के साथ शेयर नहीं है। Drive में फोल्डर खोलें, Share पर क्लिक करें और इम्पोर्ट विंडो में दिखने वाले अकाउंट को Viewer बनाकर जोड़ें, या General access को Anyone with the link कर दें। फिर से Check folder पर क्लिक करें।",
          },
        },
        {
          q: {
            en: "Can I import into an album that already exists?",
            hi: "क्या पहले से बने एल्बम में इम्पोर्ट कर सकते हैं?",
          },
          a: {
            en: "No. Each import makes a new album. You can still add more photos to it later with Add photos or videos.",
            hi: "नहीं। हर इम्पोर्ट एक नया एल्बम बनाता है। बाद में Add photos or videos से उसमें और फोटो जोड़ सकते हैं।",
          },
        },
        {
          q: {
            en: "Why can't I import a project's folder?",
            hi: "किसी प्रोजेक्ट का फोल्डर इम्पोर्ट क्यों नहीं होता?",
          },
          a: {
            en: "Folders in DNMS's project file storage belong to that project's team, so they can't go into the company gallery. Copy the photos to a separate Drive folder and import that one.",
            hi: "DNMS की प्रोजेक्ट फाइल स्टोरेज के फोल्डर उस प्रोजेक्ट की टीम के होते हैं, इसलिए वो कंपनी गैलरी में नहीं जा सकते। फोटो को Drive के किसी अलग फोल्डर में कॉपी करें और वो फोल्डर इम्पोर्ट करें।",
          },
        },
        {
          q: {
            en: "I don't see Import from Google Drive. Why?",
            hi: "मुझे Import from Google Drive नहीं दिख रहा। क्यों?",
          },
          a: {
            en: "The button shows only for companies that use DNMS with Google Drive. If yours doesn't, add the photos to an album with Add photos or videos instead.",
            hi: "ये बटन सिर्फ़ उन कंपनियों को दिखता है जो DNMS को Google Drive के साथ इस्तेमाल करती हैं। अगर आपकी कंपनी ऐसा नहीं करती, तो फोटो Add photos or videos से एल्बम में जोड़ें।",
          },
        },
      ],
    },
    {
      id: "delete-own",
      title: { en: "Remove a photo you added", hi: "अपनी जोड़ी हुई फोटो हटाएँ" },
      steps: [
        {
          text: {
            en: "Open the album and point your mouse at your photo. Click the red bin (1) next to the download button.",
            hi: "एल्बम खोलें और अपनी फोटो पर माउस ले जाएँ। डाउनलोड बटन के पास लाल डस्टबिन (1) पर क्लिक करें।",
          },
          shot: {
            id: "photo-gallery-delete-own",
            as: "employee",
            path: "/gallery/team-outing-lonavala",
            actions: [{ hover: { role: "button", name: "Delete", nth: 0 } }],
            highlight: [{ role: "button", name: "Delete", nth: 0 }],
          },
        },
        {
          text: {
            en: "Click Delete to confirm. The file is removed for good and can't be brought back.",
            hi: "पक्का करने के लिए Delete पर क्लिक करें। फाइल हमेशा के लिए हट जाती है और वापस नहीं आ सकती।",
          },
        },
      ],
      faq: [
        {
          q: {
            en: "Why is there no bin on some photos?",
            hi: "कुछ फोटो पर डस्टबिन क्यों नहीं दिखता?",
          },
          a: {
            en: "You can only remove photos you added yourself. To remove someone else's photo, ask HR.",
            hi: "आप सिर्फ अपनी जोड़ी हुई फोटो हटा सकते हैं। किसी और की फोटो हटवानी हो, तो HR से कहें।",
          },
        },
      ],
    },
    {
      id: "manage",
      title: {
        en: "For HR: remove any photo or a whole album",
        hi: "HR के लिए: कोई भी फोटो या पूरा एल्बम हटाएँ",
      },
      permission: PERMISSIONS.GALLERY_WRITE,
      steps: [
        {
          text: {
            en: "You can remove anyone's photo the same way - open the album, point at the photo and click the red bin.",
            hi: "आप इसी तरह किसी की भी फोटो हटा सकते हैं - एल्बम खोलें, फोटो पर माउस ले जाएँ और लाल डस्टबिन पर क्लिक करें।",
          },
        },
        {
          text: {
            en: "To delete a whole album, click the bin (1) next to its name on the Photo Gallery page, then click Delete album. Every photo and video in it is deleted for good.",
            hi: "पूरा एल्बम डिलीट करने के लिए Photo Gallery पेज पर उसके नाम के पास डस्टबिन (1) पर क्लिक करें, फिर Delete album पर। उसकी सारी फोटो और वीडियो हमेशा के लिए डिलीट हो जाती हैं।",
          },
          shot: {
            id: "photo-gallery-delete-album",
            as: "hr",
            path: "/gallery",
            highlight: [{ role: "button", name: "Delete Team Outing - Lonavala" }],
          },
        },
      ],
    },
  ],
}
