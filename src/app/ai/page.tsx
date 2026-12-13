import { Header } from "../../components/Header.tsx";
import { Placeholder } from "../../components/Placeholder.tsx";

export default function Page() {
  return (
    <>
      <Header current="/ai" />
      <Placeholder title="AI" blurb="AI outside healthcare" />
    </>
  );
}
