/** The frame of our own app: the menu and the page, with our bar, footer and chat around them. */
import { useEffect, useState } from 'react';
import ConvertToUml from '../../components/ConvertToUml';
import Footer from '../../components/Footer';
import ModelLayout from '../../components/ModelLayout';
import Navbar from '../../components/Navbar';
import ProjectProblems from '../../components/ProjectProblems';
import { useOffers } from '../../model/hooks';
import AIChatPanel from '../../plugins/ai-assistance/components/AIChatPanel';

export default function ShellLayout() {
  const [chatOpen, setChatOpen] = useState(false);
  const hasChat = useOffers('chat');
  const hasProjects = useOffers('projects');

  // ⌘K / Ctrl-K opens the chat; the panel puts the focus in it (#126).
  useEffect(() => {
    const onOpenChat = () => setChatOpen(true);
    window.addEventListener('ai-chat:open', onOpenChat);
    return () => window.removeEventListener('ai-chat:open', onOpenChat);
  }, []);

  return (
    <ModelLayout
      className="h-screen"
      top={(toggleMenu) => (
        <>
          <Navbar toggleSidebar={toggleMenu} toggleChat={hasChat ? () => setChatOpen((open) => !open) : undefined} chatOpen={chatOpen} />
          {hasProjects && <ProjectProblems />}
          {hasProjects && <ConvertToUml />}
        </>
      )}
    >
      <Footer />
      {hasChat && <AIChatPanel open={chatOpen} onClose={() => setChatOpen(false)} />}
    </ModelLayout>
  );
}
