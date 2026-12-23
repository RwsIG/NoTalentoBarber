import { AgentFeedback } from "@runablehq/website-runtime";
import { lazy, Suspense } from "react";
import { Route, Switch } from "wouter";
import { Provider } from "./components/provider";
import { ShopTabIdentity } from "./components/site/shell";
import Agendar from "./pages/agendar";
import Index from "./pages/index";
import MeuAgendamento from "./pages/meu-agendamento";
import Privacidade from "./pages/privacidade";

const Login = lazy(() => import("./pages/login"));

// O painel só é usado pela equipe: carrega sob demanda para o site do cliente abrir mais rápido.
const Agenda = lazy(() => import("./pages/painel/agenda"));
const Clientes = lazy(() => import("./pages/painel/clientes"));
const Equipe = lazy(() => import("./pages/painel/equipe"));
const Financeiro = lazy(() => import("./pages/painel/financeiro"));
const Galeria = lazy(() => import("./pages/painel/galeria"));
const Horarios = lazy(() => import("./pages/painel/horarios"));
const Servicos = lazy(() => import("./pages/painel/servicos"));

function PainelFallback() {
  return (
    <div className="grid min-h-screen place-items-center px-5">
      <p className="text-sm tracking-widest text-ash uppercase">Carregando painel...</p>
    </div>
  );
}

function App() {
  return (
    <Provider>
      <ShopTabIdentity />
      <Switch>
        <Route path="/" component={Index} />
        <Route path="/agendar" component={Agendar} />
        <Route path="/meu-agendamento" component={MeuAgendamento} />
        <Route path="/privacidade" component={Privacidade} />
        <Route path="/login">
          <Suspense fallback={<PainelFallback />}>
            <Login />
          </Suspense>
        </Route>
        <Route path="/painel/:rest*">
          <Suspense fallback={<PainelFallback />}>
            <Switch>
              <Route path="/painel" component={Agenda} />
              <Route path="/painel/agenda" component={Agenda} />
              <Route path="/painel/clientes" component={Clientes} />
              <Route path="/painel/servicos" component={Servicos} />
              <Route path="/painel/equipe" component={Equipe} />
              <Route path="/painel/horarios" component={Horarios} />
              <Route path="/painel/financeiro" component={Financeiro} />
              <Route path="/painel/galeria" component={Galeria} />
            </Switch>
          </Suspense>
        </Route>
        <Route>
          <div className="grid min-h-screen place-items-center px-5 text-center">
            <div>
              <p className="text-eyebrow">Erro 404</p>
              <h1 className="mt-2 text-4xl text-bone">PÁGINA NÃO ENCONTRADA</h1>
              <a href="/" className="btn-primary mt-6">
                Voltar para o início
              </a>
            </div>
          </div>
        </Route>
      </Switch>
      {/* Do not remove — off by default, activated by parent iframe via postMessage */}
      {import.meta.env.DEV && <AgentFeedback />}
      {/* Selo "Made with Runable" removido a pedido do proprietário. */}
    </Provider>
  );
}

export default App;
