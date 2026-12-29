import TextPage from "@/app/components/TextPage";

export const metadata = { title: "Copyright & sources | PraxisCompliance" };

export default function CopyrightPage() {
  return (
    <TextPage title="Copyright & sources" intro="Where the text in this app comes from">
      <section>
        <h2>About This Prototype</h2>
        <p>
          PraxisCompliance is a student prototype that uses sample data. Do not use it for real permit decisions.
          Check the official building code and ask your local building authority.
        </p>
      </section>
      <section>
        <h2>Building Code Names</h2>
        <p>
          NBC 2016 and other building code names belong to the organizations that publish them. Using a name here
          does not mean that its owner has reviewed or approved this app.
        </p>
      </section>
      <section>
        <h2>Building Code Text</h2>
        <p>
          The clauses labeled NBC 2016 in this app are synthetic sample text, not a copy of the code. The wording,
          clause numbers and measurements may not match the official version.
        </p>
      </section>
      <section>
        <h2>Other Sample Content</h2>
        <p>
          The blueprints, correction letters, reviewer patterns and permit applications in this app are also sample
          data. They do not describe actual projects or decisions.
        </p>
      </section>
    </TextPage>
  );
}
