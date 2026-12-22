import { NavLink } from "react-router-dom";

export interface TabItem {
  to: string;
  label: string;
  end?: boolean;
}

export function Tabs({ itens }: { itens: TabItem[] }) {
  if (itens.length < 2) return null;

  return (
    <div className="tabs">
      {itens.map((item) => (
        <NavLink key={item.to} to={item.to} end={item.end} className="tab">
          {item.label}
        </NavLink>
      ))}
    </div>
  );
}
