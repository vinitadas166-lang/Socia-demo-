export interface TestimonialItem {
  picture: string;
  name: string;
  description: string;
  content: string;
}

export const testimonials1: TestimonialItem[] = [
  {
    picture: '/auth/avatars/david.jpg',
    name: 'David Chen',
    description: 'Founder & Creator',
    content:
      'Socia completely simplified our multi-channel publishing workflow. Scheduling across X, LinkedIn, and YouTube takes minutes now.',
  },
  {
    picture: '/auth/avatars/maria.jpg',
    name: 'Maria Gomez',
    description: 'Head of Growth',
    content:
      'Having calendar previews, team approvals, and analytics in one clean workspace saved us hours every single week.',
  },
  {
    picture: '/auth/avatars/ali.jpg',
    name: 'Ali Rahman',
    description: 'Indie Hacker',
    content:
      'Fast, clean, and supports every platform we actually use. Easily my favorite scheduling tool.',
  },
  {
    picture: '/auth/avatars/anica.jpg',
    name: 'Anica Novak',
    description: 'Social Media Lead',
    content:
      'Managing client channels and media assets from one calendar keeps our whole team aligned.',
  },
];

export const testimonials2: TestimonialItem[] = [
  {
    picture: '/auth/avatars/josh.jpg',
    name: 'Josh Miller',
    description: 'Product Builder',
    content:
      'Thread drafting and cross-posting work effortlessly. Our engagement doubled within the first month.',
  },
  {
    picture: '/auth/avatars/kiley.jpeg',
    name: 'Kiley Brooks',
    description: 'Marketing Director',
    content:
      'The platform previews let us catch formatting issues before anything goes live. Huge time saver.',
  },
  {
    picture: '/auth/avatars/vincent.jpg',
    name: 'Vincent Laurent',
    description: 'Agency Owner',
    content:
      'We switched our entire agency to Socia. Client onboarding and channel management are effortless.',
  },
  {
    picture: '/auth/avatars/henry.jpg',
    name: 'Henry Park',
    description: 'Developer Advocate',
    content:
      'Scheduling developer content across Bluesky, Dev.to, LinkedIn, and X in one click is a game changer.',
  },
];
