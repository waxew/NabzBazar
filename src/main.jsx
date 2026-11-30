import { Component } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App.jsx';
import './market.css';

class AppRecovery extends Component {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  render() {
    if (!this.state.failed) return this.props.children;
    return <main className="app-recovery" role="alert">
      <h1>نبض بازار</h1>
      <p>در نمایش برنامه خطایی رخ داد.</p>
      <button className="wide-button" onClick={() => window.location.reload()}>بارگذاری دوبارهٔ برنامه</button>
    </main>;
  }
}

createRoot(document.getElementById('root')).render(<AppRecovery><App /></AppRecovery>);
