import { useEffect } from 'react';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import RootStack from './src/navigation/RootStack';
import { walletConnectProjectId } from './src/app/env';
import { initWalletKit, getWalletKit } from './src/wallet/walletKit';
import { listenSessionProposals } from './src/wallet/sessionActions';
import {
  listenSessionAuthenticate,
  listenSessionRequests,
} from './src/wallet/requestActions';

function App() {
  useEffect(() => {
    const projectId = walletConnectProjectId();
    if (projectId.length === 0) {
      return;
    }
    void initWalletKit(projectId)
      .then(() => {
        listenSessionProposals();
        listenSessionRequests();
        listenSessionAuthenticate();
        void getWalletKit();
      })
      .catch(() => {
        // Pairing stays unavailable until the next launch with a valid project id.
      });
  }, []);

  return (
    <SafeAreaProvider>
      <RootStack />
    </SafeAreaProvider>
  );
}

export default App;
