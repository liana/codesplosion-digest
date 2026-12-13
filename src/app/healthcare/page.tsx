import { Header } from "../../components/Header.tsx";
import { Placeholder } from "../../components/Placeholder.tsx";

export default function Page() {
  return (
    <>
      <Header current="/healthcare" />
      <Placeholder title="Healthcare" blurb="Healthcare, including healthcare AI and biotech news" />
    </>
  );
}
