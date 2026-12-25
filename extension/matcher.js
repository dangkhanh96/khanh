/**
 * Golden Gate Medical Supplier JSC — Strict Medical Product & Region Matching Engine (0 AI Tokens)
 * Chỉ nhận gói thầu thuộc cơ sở Y TẾ / BỆNH VIỆN và khớp danh mục Golden Gate Neuro.
 */

const DEFAULT_GOLDEN_GATE_PRODUCTS = [
  {
    group: "Vật tư Titan vá sọ & Hàm mặt",
    name: "Lưới titan vá sọ phẳng (Titan Dynamic Mesh)",
    brand: "ANTON HIPP",
    keywords: ["lưới titan", "lưới titanium", "vá sọ", "tạo hình sọ", "khuyết sọ", "cranioplasty", "titan mesh"]
  },
  {
    group: "Vật tư Titan vá sọ & Hàm mặt",
    name: "Lưới titan vá sọ tạo hình 3D theo CT-Scan",
    brand: "ANTON HIPP",
    keywords: ["lưới titan 3d", "lưới vá sọ 3d", "tạo hình sọ 3d", "khuyết sọ 3d", "vá sọ 3d"]
  },
  {
    group: "Vật tư Titan vá sọ & Hàm mặt",
    name: "Nẹp titan mini & Nẹp vá lỗ khoan sọ",
    brand: "ANTON HIPP",
    keywords: [
      "nẹp mini", "nẹp titan", "nẹp sọ não", "nẹp vá lỗ khoan sọ", "vá lỗ khoan sọ",
      "nẹp hàm mặt", "nẹp xương hàm", "nẹp hàm dưới", "nẹp hàm trên",
      "nẹp kết hợp xương hàm", "nẹp phẫu thuật kết hợp xương hàm", "kết hợp xương hàm mặt",
      "kết hợp xương hàm dưới", "kết hợp xương hàm trên", "mũi khoan mini",
      "burr hole cover", "cranial plate"
    ]
  },
  {
    group: "Vật tư Titan vá sọ & Hàm mặt",
    name: "Vít mini tự khoan titanium (Sọ não – Hàm mặt)",
    brand: "ANTON HIPP",
    keywords: [
      "vít mini", "vít mini tự khoan", "vít tự khoan titanium", "vít titan sọ não",
      "vít sọ não", "vít hàm mặt", "hàm mặt tự khoan", "vít titan buộc hàm",
      "vít kết hợp xương hàm", "vít phẫu thuật kết hợp xương hàm", "vít xương hàm",
      "vít hàm dưới", "vít hàm trên", "nẹp vít sọ não", "nẹp vít hàm mặt", "nẹp sàn hốc mắt"
    ]
  },
  {
    group: "Vật tư Titan vá sọ & Hàm mặt",
    name: "Kẹp túi phình mạch máu não (Aneurysm Clips)",
    brand: "ANTON HIPP",
    keywords: ["kẹp túi phình", "kẹp phình mạch", "clip phình mạch", "kẹp mạch máu não", "túi phình mạch máu não", "aneurysm clip"]
  },
  {
    group: "Dẫn lưu dịch não tủy (CSF)",
    name: "Van dẫn lưu dịch não tủy VP Shunt điều chỉnh áp lực",
    brand: "SOPHYSA",
    keywords: ["van dẫn lưu dịch não tủy", "vp shunt", "dẫn lưu não thất ổ bụng", "sophysa", "van chống siphon", "shunt não thất", "não thất ổ bụng"]
  },
  {
    group: "Dẫn lưu dịch não tủy (CSF)",
    name: "Van dẫn lưu dịch não tủy VP Shunt áp lực cố định",
    brand: "SOPHYSA / WELLONG",
    keywords: ["van dẫn lưu dịch não tủy", "vp shunt", "shunt não thất", "não thất ổ bụng", "wellong"]
  },
  {
    group: "Dẫn lưu dịch não tủy (CSF)",
    name: "Hệ thống dẫn lưu dịch não tủy ra ngoài (EVD)",
    brand: "WELLONG / BMI",
    keywords: [
      "dẫn lưu dịch não tủy từ não thất ra ngoài",
      "dẫn lưu dịch não tủy ra ngoài",
      "dẫn lưu não thất ra ngoài",
      "não thất ra ngoài",
      "bộ dẫn lưu dịch não tủy",
      "bộ dẫn lưu não thất",
      "dẫn lưu dịch não tủy",
      "external ventricular drainage",
      "evd"
    ]
  },
  {
    group: "Đo áp lực nội sọ (ICP)",
    name: "Máy đo áp lực nội sọ Pressio 2",
    brand: "SOPHYSA",
    keywords: ["máy đo áp lực nội sọ", "monitor đo áp lực nội sọ", "icp monitor", "pressio 2", "theo dõi áp lực nội sọ", "áp lực nội sọ"]
  },
  {
    group: "Đo áp lực nội sọ (ICP)",
    name: "Catheter / Kim đo áp lực nội sọ ICP Sophysa",
    brand: "SOPHYSA",
    keywords: ["kim đo áp lực nội sọ", "catheter đo áp lực nội sọ", "cảm biến áp lực nội sọ", "sensor icp", "dây đo áp lực nội sọ", "áp lực nội sọ"]
  },
  {
    group: "Đo áp lực nội sọ (ICP)",
    name: "Máy & Bộ kim đo áp lực nội sọ Camino",
    brand: "NATUS NEURO",
    keywords: ["máy đo áp lực nội sọ", "camino icp", "natus neuro", "bộ kim đo áp lực nội sọ", "cảm biến icp", "đo áp lực nội sọ"]
  },
  {
    group: "Phẫu thuật Cột sống",
    name: "Đĩa đệm nhân tạo / Miếng ghép liên thân đốt sống PEEK (Coroent)",
    brand: "NUVASIVE",
    keywords: ["đĩa đệm nhân tạo", "miếng ghép liên thân đốt sống", "miếng ghép peek", "cage cột sống", "lồng ghép cột sống", "coroent", "tlif", "plif", "acdf", "đĩa đệm cột sống"]
  },
  {
    group: "Phẫu thuật Cột sống",
    name: "Hệ thống nẹp vít cột sống ngực – thắt lưng (Armada)",
    brand: "NUVASIVE",
    keywords: ["nẹp vít cột sống", "vít cuống cung", "vít đa trục cột sống", "cố định cột sống", "pedicle screw", "nẹp cột sống", "vít cột sống"]
  },
  {
    group: "Phẫu thuật Cột sống",
    name: "Hệ thống nẹp vít cột sống cổ sau & cổ trước (VuePoint / Helix)",
    brand: "NUVASIVE",
    keywords: ["nẹp vít cổ trước", "nẹp vít cổ sau", "nẹp cột sống cổ", "cố định cột sống cổ", "chẩm cổ ngực", "vuepoint", "nuvasive", "cột sống cổ"]
  }
];

// Nhóm từ khóa chuyên khoa rộng (chỉ áp dụng sau khi ĐÃ xác nhận là gói Y TẾ)
const BROAD_NEURO_SPINE_KEYWORDS = [
  "ngoai than kinh",
  "phau thuat so nao",
  "phau thuat cot song",
  "vat tu cot song",
  "vat tu so nao",
  "chan thuong so nao",
  "than kinh cot song",
  "phau thuat ham mat"
];

// Từ khóa nhận diện CHỦ ĐẦU TƯ / ĐƠN VỊ MỜI THẦU là cơ sở Y TẾ thực thụ
const HEALTHCARE_BUYER_KEYWORDS = [
  "benh vien",
  "trung tam y te",
  "so y te",
  "bo y te",
  "benh xa",
  "phong kham",
  "tram y te",
  "y te du phong",
  "kiem soat benh tat",
  "vien y hoc",
  "vien huyet hoc",
  "vien tim",
  "vien mat",
  "vien bong",
  "vien ung buou",
  "vien pasteur",
  "vien sot ret",
  "vien dinh duong",
  "vien kiem nghiem",
  "vien y duoc",
  "vien rang ham mat",
  "vien chan thuong chinh hinh",
  "vien ve sinh dich te",
  "dai hoc y",
  "y duoc",
  "quan y",
  "phuc hoi chuc nang",
  "dieu duong",
  "da khoa",
  "san nhi",
  "nhi dong",
  "ung buou",
  "chan thuong chinh hinh",
  "rang ham mat",
  "tam than",
  "da lieu",
  "y hoc co truyen",
  "lao va benh phoi",
  "benh phoi",
  "nhiet doi",
  "truyen mau",
  "huyet hoc",
  "noi tiet"
];

// Từ khóa nhận diện TIÊU ĐỀ GÓI THẦU rõ ràng là Y TẾ (phòng trường hợp UBND/Ban QLDA mua hộ cho bệnh viện)
const HEALTHCARE_TITLE_KEYWORDS = [
  "y te",
  "benh vien",
  "kham chua benh",
  "kham benh",
  "chua benh",
  "phau thuat",
  "ngoai than kinh",
  "so nao",
  "dich nao tuy",
  "ap luc noi so",
  "vp shunt",
  "va so",
  "tui phinh mach mau nao",
  "dot song",
  "cot song",
  "benh nhan",
  "nguoi benh",
  "sinh pham",
  "hoa chat xet nghiem",
  "vat tu tieu hao y te",
  "vat tu y te",
  "thiet bi y te",
  "trang thiet bi y te",
  "khoa ngoai",
  "khoa hoi suc",
  "khoa cap cuu"
];

// Loại trừ dứt khoát các lĩnh vực KHÔNG PHẢI Y TẾ (kể cả khi xuất hiện từ đồng âm như vít, van, lưới, ICP-MS...)
const NON_MEDICAL_EXCLUDE_KEYWORDS = [
  "thi cong xay dung",
  "xay lap",
  "duong giao thong",
  "cau duong",
  "thuy loi",
  "dien luc",
  "truyen tai dien",
  "tram bien ap",
  "chieu sang cong cong",
  "cay xanh",
  "thu gom rac",
  "cap thoat nuoc",
  "nuoc sach nong thon",
  "tu van giam sat thi cong",
  "tu van thiet ke ban ve thi cong",
  "cai tao sua chua tru so",
  "sua chua duong",
  "quang pho icp",
  "khoi pho icp",
  "icp-ms",
  "icp-oes",
  "phan tich moi truong",
  "quan trac moi truong",
  "ban ton",
  "nhom kinh",
  "cua cuon",
  "boi duong doc hai",
  "boi duong bang hien vat",
  "hien vat cho nhan vien",
  "suat an",
  "ve sinh cong nghiep",
  "dich vu bao ve",
  "giat la",
  "van hoa the thao",
  "nong nghiep",
  "lam nghiep",
  "thuy san",
  "dau khi",
  "nha may nhiet dien",
  "nha may thuy dien",
  "bao tri thang may",
  "he thong pccc",
  "phong chay chua chay",
  "camera giam sat",
  "mang lan",
  "may tinh de ban",
  "van phong pham",
  "dong phuc hoc sinh",
  "thiet bi day hoc",
  "do choi mam non"
];

// Danh sách đầy đủ tỉnh/thành từ Quảng Trị trở vào (cả tên trước và sau sáp nhập 1/7/2025)
const ALLOWED_PROVINCES_SOUTH_OF_QUANG_TRI = [
  "quang tri", "quang binh", "thua thien hue", "hue", "da nang", "quang nam",
  "quang ngai", "binh dinh", "phu yen", "khanh hoa", "ninh thuan", "binh thuan",
  "kon tum", "gia lai", "dak lak", "dak nong", "lam dong",
  "binh phuoc", "tay ninh", "binh duong", "dong nai", "ba ria", "vung tau",
  "ho chi minh", "tp hcm", "tphcm",
  "long an", "tien giang", "ben tre", "tra vinh", "vinh long", "dong thap",
  "an giang", "kien giang", "can tho", "hau giang", "soc trang", "bac lieu", "ca mau",
  // Các bệnh viện / địa bàn đặc trưng từ Quảng Trị trở vào (khi thẻ YCBG không ghi tên tỉnh)
  "cho ray", "nhi dong 1", "nhi dong 2", "nhi dong thanh pho", "nhan dan 115",
  "nhan dan gia dinh", "tu du", "hung vuong", "trung vuong", "binh dan",
  "lanh binh thang", "binh chanh", "cu chi", "hoc mon", "thu duc", "quan y 175",
  "quan y 7a", "quan y 7b", "quan y 17", "ben san", "xuan loc", "phu quoc",
  "kon ray", "ngoc hoi", "an thoi dong", "lap vo", "thong nhat", "tay nguyen",
  "mien dong", "199 bo cong an", "c da nang"
];

const EXCLUDED_NORTHERN_PROVINCES = [
  "thanh hoa", "nghe an", "ha tinh", "ha noi", "hai phong", "quang ninh",
  "bac ninh", "bac giang", "hai duong", "hung yen", "thai binh", "nam dinh",
  "ninh binh", "ha nam", "vinh phuc", "phu tho", "thai nguyen", "lang son",
  "cao bang", "bac kan", "tuyen quang", "ha giang", "lao cai", "yen bai",
  "dien bien", "lai chau", "son la", "hoa binh",
  // Các bệnh viện tuyến trung ương / huyện phía Bắc thường không ghi tên tỉnh trên thẻ YCBG
  "viet duc", "bach mai", "benh vien k", "benh vien e", "benh vien 19-8", "benh vien 198",
  "benh vien 108", "benh vien trung uong quan doi 108", "benh vien 103", "benh vien 354",
  "mat trung uong", "tai mui hong trung uong", "rang ham mat trung uong", "nhi trung uong",
  "phu san trung uong", "noi tiet trung uong", "phoi trung uong", "da lieu trung uong",
  "nhiet doi trung uong", "y hoc co truyen trung uong", "thanh nhan", "xanh pon",
  "duc giang", "dong da", "ha dong", "dan phuong", "my duc", "ba vi", "son tay",
  "chuong my", "ung hoa", "thuong tin", "phu xuyen", "soc son", "dong anh",
  "gia lam", "hoai duc", "quoc oai", "thach that", "thanh tri", "thanh oai",
  "me linh", "vat lai", "tuan giao", "bao thang", "thanh thuy", "viet tiep",
  "uong bi", "bai chay", "tam anh ha noi", "huu nghi viet xo"
];

function normalizeVN(str) {
  if (!str) return "";
  return String(str)
    .replace(/đ/g, "d")
    .replace(/Đ/g, "D")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();
}

function escapeRegExp(s) {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function containsKeyword(normalizedText, rawKeyword) {
  const kw = normalizeVN(rawKeyword);
  if (!kw || !normalizedText) return false;
  if (kw.length <= 4 && !kw.includes(" ")) {
    const re = new RegExp(`(?:^|[^a-z0-9])${escapeRegExp(kw)}(?:$|[^a-z0-9])`, "i");
    return re.test(normalizedText);
  }
  return normalizedText.includes(kw);
}

function isLocationFromQuangTriSouthward(locationText, hospitalText, strict = false) {
  const locNorm = normalizeVN(locationText || "");
  const hospNorm = normalizeVN(hospitalText || "");
  const combined = `${locNorm} ${hospNorm}`.trim();
  if (!combined) return !strict;

  // 1. Kiểm tra khớp rõ ràng các tỉnh/thành & bệnh viện từ Quảng Trị trở vào
  for (const allowed of ALLOWED_PROVINCES_SOUTH_OF_QUANG_TRI) {
    if (containsKeyword(combined, allowed)) return true;
  }

  // 2. Loại ngay nếu thuộc danh sách tỉnh/bệnh viện/huyện phía Bắc
  for (const excluded of EXCLUDED_NORTHERN_PROVINCES) {
    if (containsKeyword(combined, excluded)) return false;
  }

  // 3. Nếu đã có địa chỉ cụ thể (E-TBMT hoặc sau khi mở chi tiết strict=true) mà KHÔNG khớp tỉnh nào từ Quảng Trị trở vào -> LOẠI!
  if (strict || locNorm.length >= 6) {
    return false;
  }

  // Chỉ cho qua tạm thời khi thẻ YCBG chưa ghi địa chỉ để vào trang chi tiết kiểm tra chặt (strict=true)
  return true;
}

/**
 * Kiểm tra CHẶT: Gói thầu BẮT BUỘC phải thuộc lĩnh vực Y TẾ
 * (Chủ đầu tư là Bệnh viện/Cơ sở y tế HOẶC tiêu đề gói ghi rõ mua sắm Y tế / Phẫu thuật / Thần kinh / Cột sống)
 * đồng thời KHÔNG nằm trong danh mục loại trừ (xây lắp, điện lực, ICP-MS, CNTT, trường học...).
 */
function isHealthcareContext(hospital, title, detailText) {
  const buyerNorm = normalizeVN(hospital || "");
  const titleNorm = normalizeVN(title || "");
  const headerCombined = `${buyerNorm} ${titleNorm}`;

  // Loại ngay nếu tiêu đề hoặc chủ đầu tư thuộc nhóm phi y tế
  for (const neg of NON_MEDICAL_EXCLUDE_KEYWORDS) {
    if (titleNorm.includes(neg) || buyerNorm.includes(neg)) {
      return false;
    }
  }

  // Kiểm tra chủ đầu tư có phải đơn vị y tế không
  const buyerIsMedical = HEALTHCARE_BUYER_KEYWORDS.some((h) => buyerNorm.includes(h));

  // Kiểm tra tiêu đề gói thầu có phải gói y tế không
  const titleIsMedical = HEALTHCARE_TITLE_KEYWORDS.some((h) => titleNorm.includes(h));

  // Nếu chủ đầu tư là bệnh viện nhưng lại đi mua văn phòng phẩm / sửa nhà / xe cộ / xây lắp -> vẫn loại ở bước NON_MEDICAL_EXCLUDE_KEYWORDS trên.
  // Bắt buộc ít nhất 1 trong 2 (Chủ đầu tư là cơ sở y tế HOẶC tiêu đề ghi rõ y tế/phẫu thuật)
  if (!buyerIsMedical && !titleIsMedical) {
    return false;
  }

  // Kiểm tra thêm trong detailText xem có phải bẫy ICP-MS / ICP-OES không
  const detailNorm = normalizeVN(detailText || "");
  if ((detailNorm.includes("icp-ms") || detailNorm.includes("icp-oes") || detailNorm.includes("quang pho icp")) && !detailNorm.includes("ap luc noi so")) {
    return false;
  }

  // Tránh trường hợp tiêu đề hoàn toàn không liên quan y tế dù chủ đầu tư chứa chữ "y tế" (vd: mua bàn ghế, sửa xe, bảo vệ, vệ sinh)
  const nonMedicalServiceAtHospital = [
    "dich vu bao ve", "dich vu ve sinh", "giat ui", "thu gom chat thai",
    "sua chua nha", "cai tao nha", "xay dung khoi nha", "lap dat dieu hoa",
    "may lanh", "in an bieu mau", "mua sam o to", "xe cuu thuong",
    "suat an", "cang tin", "giu xe", "bao hiem chay no", "phan mem quan ly"
  ];
  if (nonMedicalServiceAtHospital.some((s) => titleNorm.includes(s))) {
    return false;
  }

  return Boolean(headerCombined);
}

function matchTenderAgainstCatalog(tender, detailText, itemRows, catalogProducts) {
  const products = (catalogProducts && catalogProducts.length > 0)
    ? catalogProducts
    : DEFAULT_GOLDEN_GATE_PRODUCTS;

  if (!isHealthcareContext(tender.hospital, tender.title, detailText)) {
    return {
      matched: false,
      matchLevel: "Không khớp",
      matchedItems: "",
      reason: "Loại: Không phải gói vật tư/thiết bị y tế"
    };
  }

  const titleNorm = normalizeVN(tender.title || "");
  const detailNorm = normalizeVN(detailText || "");
  const combinedNorm = `${titleNorm} ${detailNorm}`.trim();
  const rawCombinedLower = `${tender.title || ""} ${detailText || ""}`.toLowerCase();
  const hasAccentedVaSo = (txt) => /(?:^|[^\p{L}\p{N}])vá\s+sọ(?:$|[^\p{L}\p{N}])/u.test(String(txt || "").toLowerCase());

  // Danh sách từ khóa nguy hiểm dễ gây nhiễu nếu đứng riêng lẻ -> tự động bỏ qua nếu người dùng cũ còn lưu
  const ambiguousSingleKeywords = new Set(["icp", "peek", "van dieu chinh ap luc", "vit tu khoan", "armada", "helix", "polaris", "camino", "natus"]);

  const matchedSummaries = [];
  const matchedKeywordsAll = new Set();

  for (const prod of products) {
    const kws = Array.isArray(prod.keywords) ? prod.keywords : [];
    const hitKws = [];
    for (const kw of kws) {
      const kwNorm = normalizeVN(kw);
      if (!kwNorm || ambiguousSingleKeywords.has(kwNorm)) continue;
      // "vá sọ" khi bỏ dấu thành "va so" trùng với "và số" ("Số hiệu gói thầu và số E-TBMT") -> BẮT BUỘC khớp có dấu!
      if (kwNorm === "va so") {
        if (hasAccentedVaSo(rawCombinedLower)) {
          hitKws.push(kw);
          matchedKeywordsAll.add(kwNorm);
        }
        continue;
      }
      if (containsKeyword(combinedNorm, kw)) {
        hitKws.push(kw);
        matchedKeywordsAll.add(kwNorm);
      }
    }
    if (hitKws.length > 0) {
      matchedSummaries.push(`${prod.name} [${hitKws.slice(0, 3).join(", ")}]`);
    }
  }

  const matchedLineSnippets = [];
  if (Array.isArray(itemRows) && itemRows.length > 0 && matchedKeywordsAll.size > 0) {
    for (const rowText of itemRows) {
      const rn = normalizeVN(rowText);
      for (const kw of matchedKeywordsAll) {
        const hitRow = kw === "va so" ? hasAccentedVaSo(rowText) : containsKeyword(rn, kw);
        if (hitRow) {
          const clean = String(rowText).replace(/\s+/g, " ").trim().slice(0, 110);
          if (clean && !matchedLineSnippets.includes(clean)) {
            matchedLineSnippets.push(clean);
          }
          break;
        }
      }
      if (matchedLineSnippets.length >= 4) break;
    }
  }

  if (matchedSummaries.length > 0) {
    let summary = matchedSummaries.slice(0, 4).join(" | ");
    if (matchedLineSnippets.length > 0) {
      summary += `\n• Hạng mục: ${matchedLineSnippets.join("; ")}`;
    }
    return {
      matched: true,
      matchLevel: "Khớp chính xác",
      matchedItems: summary,
      reason: matchedSummaries.slice(0, 2).join("; ")
    };
  }

  const broadHits = BROAD_NEURO_SPINE_KEYWORDS.filter((kw) => combinedNorm.includes(kw));
  if (broadHits.length > 0) {
    return {
      matched: true,
      matchLevel: "Khớp nhóm hàng",
      matchedItems: `Chuyên khoa liên quan (${broadHits.slice(0, 3).join(", ")}) – cần mở HSMT kiểm tra danh mục chi tiết`,
      reason: `Nhóm chuyên khoa: ${broadHits.slice(0, 3).join(", ")}`
    };
  }

  return {
    matched: false,
    matchLevel: "Không khớp",
    matchedItems: "",
    reason: "Gói y tế nhưng không thấy vật tư Golden Gate"
  };
}

if (typeof module !== "undefined" && module.exports) {
  module.exports = {
    DEFAULT_GOLDEN_GATE_PRODUCTS,
    normalizeVN,
    isLocationFromQuangTriSouthward,
    isHealthcareContext,
    matchTenderAgainstCatalog
  };
}
