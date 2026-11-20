import type { Metadata } from "next";
import Link from "next/link";

export const metadata: Metadata = {
  title: "นโยบายความเป็นส่วนตัว (PDPA) - NEXA Studio",
  description: "นโยบายการคุ้มครองข้อมูลส่วนบุคคลตาม พ.ร.บ. คุ้มครองข้อมูลส่วนบุคคล พ.ศ. 2562 (PDPA) สำหรับ NEXA Studio & Discord Bot",
};

export default function PrivacyPage() {
  return (
    <div style={{ maxWidth: 840, margin: "0 auto", padding: "48px 24px 80px", color: "#e2e8f0", fontFamily: "sans-serif" }}>
      <header style={{ marginBottom: 32 }}>
        <Link href="/" style={{ color: "#b2ff5a", textDecoration: "none", fontSize: "0.95rem", fontWeight: 600 }}>
          &larr; กลับสู่หน้าหลัก NEXA Studio
        </Link>
        <h1 style={{ fontSize: "2rem", fontWeight: 800, marginTop: 16, color: "#ffffff" }}>
          นโยบายความเป็นส่วนตัว (Privacy Policy &amp; PDPA)
        </h1>
        <p style={{ color: "#94a3b8", fontSize: "0.9rem" }}>
          อัปเดตล่าสุด: พฤศจิกายน 2569 (November 2026) · ปฏิบัติตาม พ.ร.บ. คุ้มครองข้อมูลส่วนบุคคล พ.ศ. 2562 (PDPA)
        </p>
      </header>

      <div style={{ display: "flex", flexDirection: "column", gap: 26, lineHeight: 1.75, fontSize: "0.98rem" }}>
        <section>
          <h2 style={{ fontSize: "1.2rem", color: "#b2ff5a", marginBottom: 8 }}>1. ผู้ควบคุมข้อมูลส่วนบุคคล (Data Controller)</h2>
          <p>
            บริการเว็บไซต์ <strong>NEXA Studio</strong> (nexamusic.duckdns.org) และบอท Discord <strong>NEXA</strong> ดำเนินการโดยทีมผู้พัฒนา <strong>NEXA Studio</strong> ซึ่งตระหนักถึงความสำคัญของการคุ้มครองข้อมูลส่วนบุคคลของผู้ใช้งานทุกท่านตามพระราชบัญญัติคุ้มครองข้อมูลส่วนบุคคล พ.ศ. 2562 (PDPA)
          </p>
        </section>

        <section>
          <h2 style={{ fontSize: "1.2rem", color: "#b2ff5a", marginBottom: 8 }}>2. ข้อมูลส่วนบุคคลที่เราเก็บรวบรวม (Data Minimization — มาตรา 22)</h2>
          <p>เราเก็บรวบรวมข้อมูลเท่าที่จำเป็นต่อการให้บริการเท่านั้น ได้แก่:</p>
          <ul style={{ paddingLeft: 20, marginTop: 8, color: "#cbd5e1" }}>
            <li><strong>ข้อมูลบัญชี Discord ผ่าน OAuth2 (Scope: <code>identify</code>, <code>guilds</code>):</strong> รหัสผู้ใช้ (Discord User ID), ชื่อผู้ใช้ (Username), รูปโปรไฟล์ (Avatar) และรายชื่อเซิร์ฟเวอร์ที่คุณเป็นสมาชิกเพื่อแสดงแดชบอร์ดควบคุมเพลง</li>
            <li><strong>ข้อมูลที่เราไม่เก็บ:</strong> เรา <strong>ไม่ขออีเมล ไม่ขอเบอร์โทรศัพท์ ไม่เก็บรหัสผ่าน Discord</strong> และไม่เก็บข้อมูลส่วนบุคคลที่มีความอ่อนไหว (Sensitive Data)</li>
            <li><strong>ข้อมูลการใช้งานระบบเพลงและผู้ช่วย AI:</strong> รายชื่อเพลงที่ขอเล่น, ข้อความที่ส่งคำสั่งให้ AI และสถานะการเปิดหน้าเว็บชั่วคราว (Live Presence)</li>
            <li><strong>ข้อมูลเสียง (Voice Audio):</strong> เสียงที่ได้รับผ่านคำสั่งเสียงจะถูกประมวลผลในหน่วยความจำชั่วคราว (RAM) แบบเรียลไทม์เท่านั้น และ<strong>ไม่มีการบันทึกไฟล์เสียงเก็บไว้ถาวร</strong></li>
          </ul>
        </section>

        <section>
          <h2 style={{ fontSize: "1.2rem", color: "#b2ff5a", marginBottom: 8 }}>3. วัตถุประสงค์และฐานทางกฎหมายในการประมวลผล (มาตรา 24)</h2>
          <ul style={{ paddingLeft: 20, color: "#cbd5e1" }}>
            <li><strong>ฐานการปฏิบัติตามสัญญา (Contract):</strong> เพื่อยืนยันตัวตน เชื่อมต่อห้องเสียง Discord และให้บริการควบคุมการเล่นเพลงตามคำสั่งของผู้ใช้</li>
            <li><strong>ฐานความยินยอม (Consent):</strong> สำหรับการจดจำบริบทการสนทนากับผู้ช่วย AI และการแสดงสถานะออนไลน์ต่อสมาชิกที่ล็อกอินแล้ว</li>
            <li><strong>ฐานประโยชน์โดยชอบด้วยกฎหมาย (Legitimate Interest):</strong> เพื่อป้องกันการใช้งานในทางที่ผิด ป้องกันสแปม และรักษาเสถียรภาพของระบบ</li>
          </ul>
        </section>

        <section>
          <h2 style={{ fontSize: "1.2rem", color: "#b2ff5a", marginBottom: 8 }}>4. ระยะเวลาการจัดเก็บข้อมูล (Data Retention)</h2>
          <ul style={{ paddingLeft: 20, color: "#cbd5e1" }}>
            <li><strong>Session ล็อกอิน:</strong> จัดเก็บเฉพาะระหว่างช่วงที่ผู้ใช้งานเข้าสู่ระบบ และสามารถยกเลิกสิทธิ์ได้ตลอดเวลาผ่านหน้า Discord Authorized Apps</li>
            <li><strong>สถานะออนไลน์บนเว็บ (Live Presence):</strong> เก็บในหน่วยความจำชั่วคราวไม่เกิน <strong>45 วินาที</strong> หลังปิดหน้าเว็บ และไม่แสดงรายชื่อให้ผู้เยี่ยมชมที่ยังไม่เข้าสู่ระบบ (Guest) เห็น</li>
            <li><strong>ประวัติการสนทนา AI และความจำส่วนตัว:</strong> จัดเก็บจนกว่าผู้ใช้งานจะสั่งลบข้อมูลด้วยตนเอง</li>
          </ul>
        </section>

        <section>
          <h2 style={{ fontSize: "1.2rem", color: "#b2ff5a", marginBottom: 8 }}>5. คุกกี้และพื้นที่จัดเก็บในเบราว์เซอร์ (Cookies &amp; Storage)</h2>
          <p>
            เว็บไซต์ใช้เฉพาะ<strong>คุกกี้ที่จำเป็นอย่างยิ่ง (Strictly Necessary Cookies)</strong> ได้แก่ <code>next-auth.session-token</code> เพื่อรักษาสถานะการเข้าสู่ระบบ และใช้ <code>localStorage</code> เพื่อจดจำการพับแถบเมนูและการรับทราบประกาศนี้ โดย<strong>ไม่มีคุกกี้ติดตามโฆษณา (Advertising / Third-Party Trackers)</strong>
          </p>
        </section>

        <section>
          <h2 style={{ fontSize: "1.2rem", color: "#b2ff5a", marginBottom: 8 }}>6. การส่งหรือโอนข้อมูลไปยังต่างประเทศ (มาตรา 28)</h2>
          <p>
            เพื่อให้ระบบทำงานได้อย่างต่อเนื่อง ข้อมูลบางส่วนจะถูกประมวลผลผ่านผู้ให้บริการโครงสร้างพื้นฐานและ API ต่างประเทศที่มีมาตรฐานความปลอดภัยสากล ได้แก่ Render (สิงคโปร์), Discord API, YouTube, LRCLIB (สำหรับค้นหาเนื้อเพลง) และผู้ให้บริการ AI API
          </p>
        </section>

        <section>
          <h2 style={{ fontSize: "1.2rem", color: "#b2ff5a", marginBottom: 8 }}>7. มาตรการรักษาความมั่นคงปลอดภัย (มาตรา 37)</h2>
          <p>
            การรับส่งข้อมูลทั้งหมดถูกเข้ารหัสผ่านโปรโตคอล HTTPS/TLS, ใช้การยืนยันตัวตนผ่านระบบ OAuth2 ทางการของ Discord โดยไม่ขอรหัสผ่าน, และจำกัดสิทธิ์บอทเฉพาะที่จำเป็นต่อการเล่นเพลงและตอบแชท (Least Privilege)
          </p>
        </section>

        <section>
          <h2 style={{ fontSize: "1.2rem", color: "#b2ff5a", marginBottom: 8 }}>8. สิทธิของเจ้าของข้อมูลส่วนบุคคล (มาตรา 30–36)</h2>
          <p>ภายใต้กฎหมาย PDPA คุณมีสิทธิ ดังต่อไปนี้:</p>
          <ul style={{ paddingLeft: 20, marginTop: 8, color: "#cbd5e1" }}>
            <li>สิทธิขอเข้าถึงและขอรับสำเนาข้อมูลส่วนบุคคล</li>
            <li>สิทธิขอแก้ไขข้อมูลให้ถูกต้องเป็นปัจจุบัน</li>
            <li><strong>สิทธิขอให้ลบหรือทำลายข้อมูล (Right to Erasure — มาตรา 33):</strong> คุณสามารถกดปุ่ม <em>&ldquo;ลบข้อมูลส่วนตัวของฉัน (PDPA)&rdquo;</em> ในหน้า <strong>My Profile</strong> ได้ทันทีตลอด 24 ชั่วโมง</li>
            <li>สิทธิขอระงับการใช้ข้อมูล, สิทธิคัดค้าน, สิทธิขอโอนย้ายข้อมูล และสิทธิถอนความยินยอม</li>
            <li>สิทธิร้องเรียนต่อ <strong>สำนักงานคณะกรรมการคุ้มครองข้อมูลส่วนบุคคล (สคส. / PDPC)</strong> หากเห็นว่ามีการละเมิดสิทธิ</li>
          </ul>
        </section>

        <section>
          <h2 style={{ fontSize: "1.2rem", color: "#b2ff5a", marginBottom: 8 }}>9. ช่องทางการติดต่อผู้ดูแลข้อมูล (Contact)</h2>
          <p>
            หากมีคำถามเกี่ยวกับนโยบายความเป็นส่วนตัว หรือต้องการใช้สิทธิเพิ่มเติมตามกฎหมาย PDPA สามารถติดต่อทีมผู้พัฒนา <strong>NEXA Studio</strong> ผ่านทางเซิร์ฟเวอร์ Discord หรือ GitHub Repository อย่างเป็นทางการของโครงการ
          </p>
        </section>
      </div>
    </div>
  );
}
