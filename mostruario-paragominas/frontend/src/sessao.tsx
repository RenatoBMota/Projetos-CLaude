import { createContext, ReactNode, useCallback, useContext, useEffect, useState } from "react";
import { api, definirAoExpirar, enviar, token, Usuario } from "./api";

interface Sessao {
  usuario: Usuario | null;
  carregando: boolean;
  entrar: (email: string, senha: string) => Promise<void>;
  sair: () => void;
  atualizar: (u: Usuario) => void;
}

const Contexto = createContext<Sessao>(null!);

export function ProvedorSessao({ children }: { children: ReactNode }) {
  const [usuario, setUsuario] = useState<Usuario | null>(null);
  const [carregando, setCarregando] = useState(true);

  const sair = useCallback(() => {
    token.gravar(null);
    setUsuario(null);
  }, []);

  useEffect(() => {
    definirAoExpirar(sair);
    if (!token.ler()) {
      setCarregando(false);
      return;
    }
    api<Usuario>("/api/auth/eu")
      .then(setUsuario)
      .catch(sair)
      .finally(() => setCarregando(false));
  }, [sair]);

  const entrar = async (email: string, senha: string) => {
    const r = await enviar<{ token: string; usuario: Usuario }>("/api/auth/login", "POST", { email, senha });
    token.gravar(r.token);
    setUsuario(r.usuario);
  };

  return (
    <Contexto.Provider value={{ usuario, carregando, entrar, sair, atualizar: setUsuario }}>
      {children}
    </Contexto.Provider>
  );
}

export const useSessao = () => useContext(Contexto);

export const PERFIS_REQUISITANTE = ["requisitante", "requisitante_geral"];

export const PERFIS_RELATORIOS = ["gestor", "admin", "aprovador_comercial", "aprovador_logistica", "deposito"];

/** Perfis que usam o Mostruário (requisições). Quem só tem perfis do módulo de exposição não vê essas telas. */
export const PERFIS_MOSTRUARIO = [
  "requisitante",
  "requisitante_geral",
  "aprovador_comercial",
  "aprovador_logistica",
  "deposito",
  "gestor",
  "admin",
];

export const PERFIS_CONFIGURACAO = ["admin", "gestor"];
export const PERFIS_INVENTARIO = ["admin", "gestor", "deposito", "gestor_filial", "conferente"];

export const PERFIS_EXPOSICAO = ["admin", "gestor", "gestor_filial", "conferente", "responsavel_exposicao", "consulta", "deposito"];

export const temPerfil = (u: Usuario | null, ...perfis: string[]) =>
  !!u && u.perfis.some((p) => perfis.includes(p));
