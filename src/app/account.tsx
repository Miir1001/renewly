import { router } from 'expo-router';
import React from 'react';

import { AccountForm } from '../components/AccountForm';

export default function Account() {
  return <AccountForm onDone={() => router.back()} />;
}
