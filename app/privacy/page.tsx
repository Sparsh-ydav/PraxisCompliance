import TextPage from "@/app/components/TextPage";

export const metadata = { title: "Privacy | PraxisCompliance" };

export default function PrivacyPolicyPage() {
  return (
    <TextPage title="Privacy" intro="What this app does with the information you give it">
      <section>
        <h2>About This Prototype</h2>
        <p>
          PraxisCompliance is a student prototype. Its blueprints, building code clauses, correction letters and
          permit applications are sample data.
        </p>
        <p>
          Please don&apos;t enter real personal data, use a real password or upload a private drawing.
        </p>
        <p>
          This page covers what the app&apos;s own code does. It does not cover Google or the web host.
        </p>
      </section>
      <section>
        <h2>Files You Upload</h2>
        <ul>
          <li>
            Your browser turns the drawing into an image, one page at a time for a PDF. The original file stays on
            your device.
          </li>
          <li>
            That image goes to the app&apos;s server, which sends it to Google Gemini to find the rooms, doors and
            windows. The app does not save the image or the finished map.
          </li>
          <li>
            The file&apos;s name, type and size are also sent to the server. The file name can appear in the
            server&apos;s log.
          </li>
          <li>
            Only the map describes your drawing. The compliance check uses a sample blueprint, which you choose or the
            file name picks.
          </li>
        </ul>
      </section>
      <section>
        <h2>What Is Sent to Google Gemini</h2>
        <p>
          The app uses Google Gemini only when its server has a Gemini API key. Without a key, nothing is sent to
          Gemini, the app uses saved sample results and drawings can&apos;t be mapped. With a key, it sends:
        </p>
        <ul>
          <li>
            <strong>When you upload a drawing:</strong> an image of the
            page you are viewing. The file&apos;s name, type and size are sent too if the name contains a word the app
            recognizes, such as &ldquo;basement&rdquo; or &ldquo;setback&rdquo;.
          </li>
          <li>
            <strong>When you run a check:</strong> one sample blueprint,
            sample NBC 2016 clauses and sample reviewer patterns. The AI result is saved on the server for about 24
            hours and reused, so not every check sends something.
          </li>
          <li>
            <strong>When you open an application in the reviewer queue:</strong>{" "}
            that sample application, including its sample applicant name, address and findings.
          </li>
        </ul>
        <p>
          This app uses Gemini&apos;s free tier. Google can use what it receives there to improve its products, and
          people may read it. Google&apos;s{" "}
          <a
            href="https://ai.google.dev/gemini-api/terms"
            target="_blank"
            rel="noopener noreferrer"
          >
            Gemini API terms
          </a>{" "}
          explain this.
        </p>
        <p>The email and password you type on the sign-in page are not sent to Gemini.</p>
      </section>
      <section>
        <h2>Demo Sign-In</h2>
        <p>
          The sign-in is a demo and does not protect anything. Any email and password works. The password is not
          checked, saved or sent anywhere.
        </p>
        <p>The app saves these items in your browser&apos;s local storage:</p>
        <ul>
            <li><strong>crossbeam-auth</strong>: that you signed in</li>
            <li><strong>crossbeam-role</strong>: the role you picked</li>
            <li><strong>crossbeam-email</strong>: the email you typed</li>
            <li><strong>praxis-theme</strong>: light or dark mode, if you switch it</li>
          </ul>
        <p>
          Signing out removes the first three. Clearing this site&apos;s data in your browser removes all of them.
        </p>
      </section>
      <section>
        <h2>Session Activity Log</h2>
        <p>
          The session activity log lists actions such as checks you run and sample applications you mark as approved
          or rejected. The log, your reviewer decisions and your letter edits are kept only in the memory of the open
          browser tab. They are gone when you reload or close it.
        </p>
      </section>
    </TextPage>
  );
}
