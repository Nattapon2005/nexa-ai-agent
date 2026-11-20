import type { Metadata } from "next";
import Link from "next/link";

export const metadata: Metadata = {
  title: "เงื่อนไขการให้บริการ (Terms of Service) - NEXA Studio",
  description: "ข้อกำหนดและเงื่อนไขการใช้งานบริการ NEXA Studio & Discord Bot",
};

export default function TermsPage() {
  return (
    <div style={{ maxWidth: 840, margin: "0 auto", padding: "48px 24px 80px", color: "#e2e8f0", fontFamily: "sans-serif" }}>
      <header style={{ marginBottom: 32 }}>
        <Link href="/" style={{ color: "#b2ff5a", textDecoration: "none", fontSize: "0.95rem", fontWeight: 600 }}>
          &larr; กลับสู่หน้าหลัก NEXA Studio
        </Link>
        <h1 style={{ fontSize: "2rem", fontWeight: 800, marginTop: 16, color: "#ffffff" }}>
          เงื่อนไขการให้บริการ (Terms of Service)
        </h1>
        <p style={{ color: "#94a3b8", fontSize: "0.9rem" }}>อัปเดตล่าสุด: พฤศจิกายน 2569 (November 2026)</p>
      </header>

      <div style={{ display: "flex", flexDirection: "column", gap: 24, lineHeight: 1.75, fontSize: "0.98rem" }}>
        <section>
          <h2 style={{ fontSize: "1.2rem", color: "#b2ff5a", marginBottom: 8 }}>1. การยอมรับเงื่อนไข</h2>
          <p>
            การเชิญบอท <strong>NEXA</strong> เข้าสู่เซิร์ฟเวอร์ Discord หรือการเข้าใช้งานหน้าเว็บ <strong>NEXA Studio</strong> ถือว่าคุณยอมรับเงื่อนไขการให้บริการฉบับนี้ รวมถึงเงื่อนไขของ Discord และ{" "}
            <Link href="/privacy" style={{ color: "#6ee7b7", textDecoration: "underline" }}>
              นโยบายความเป็นส่วนตัว (PDPA)
            </Link>{" "}
            ของเรา
          </p>
        </section>

        <section>
          <h2 style={{ fontSize: "1.2rem", color: "#b2ff5a", marginBottom: 8 }}>2. ลักษณะการให้บริการ</h2>
          <p>
            NEXA เป็นบริการบอทควบคุมเพลงและผู้ช่วย AI สำหรับชุมชน Discord โดยให้บริการตามสภาพ (&ldquo;as is&rdquo;) เพื่อความบันเทิงและอำนวยความสะดวกภายในเซิร์ฟเวอร์ ทั้งนี้ผู้พัฒนาขอสงวนสิทธิ์ในการปรับปรุงหรือพัฒนาฟีเจอร์เพิ่มเติมได้อย่างต่อเนื่อง
          </p>
        </section>

        <section>
          <h2 style={{ fontSize: "1.2rem", color: "#b2ff5a", marginBottom: 8 }}>3. ข้อห้ามในการใช้งาน</h2>
          <p>
            ห้ามผู้ใช้งานกระทำการโจมตีระบบ (DDoS), สแปมคำสั่ง, พยายามเจาะระบบ, ละเมิดสิทธิ์ของผู้อื่น หรือใช้งานในลักษณะที่ขัดต่อกฎหมายไทยและนโยบายของ Discord
          </p>
        </section>

        <section>
          <h2 style={{ fontSize: "1.2rem", color: "#b2ff5a", marginBottom: 8 }}>4. การระงับหรือยุติการให้บริการ</h2>
          <p>
            ทีมผู้พัฒนา NEXA Studio ขอสงวนสิทธิ์ในการระงับการเข้าถึงสำหรับบัญชีหรือเซิร์ฟเวอร์ที่ละเมิดเงื่อนไขข้างต้นโดยไม่ต้องแจ้งให้ทราบล่วงหน้า และผู้ใช้งานสามารถยกเลิกการใช้งานหรือสั่งลบข้อมูลส่วนตัวได้ตลอดเวลาผ่านหน้า My Profile
          </p>
        </section>
      </div>
    </div>
  );
}
