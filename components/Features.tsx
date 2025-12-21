'use client';

import { GripVertical, Save, Cloud } from 'lucide-react';

const features = [
  {
    icon: GripVertical,
    title: 'Intuitive Organization',
    description: 'Drag and drop tabs effortlessly to organize your browsing session exactly how you want it.',
  },
  {
    icon: Save,
    title: 'One-Click Stashing',
    description: 'Save all your tabs instantly with a single click. Never lose important tabs again.',
  },
  {
    icon: Cloud,
    title: 'Share Lists Instantly',
    description: 'Share your tab collections with others through shareable links. Collaborate seamlessly.',
  },
];

export default function Features() {
  return (
    <section className="h-screen flex items-center px-4 sm:px-6 lg:px-8 bg-gray-50">
      <div className="w-full">
        <div className="text-center mb-16">
          <h2 className="text-3xl sm:text-4xl font-bold text-gray-900 mb-4">
            Powerful Features
          </h2>
          <p className="text-xl text-gray-600 max-w-2xl mx-auto">
            Everything you need to manage your tabs efficiently
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-8">
          {features.map((feature, index) => {
            const Icon = feature.icon;
            return (
              <div
                key={index}
                className="bg-white rounded-xl p-8 shadow-md hover:shadow-lg transition-shadow duration-200"
              >
                <div className="w-12 h-12 bg-gradient-to-br from-blue-500 to-purple-600 rounded-lg flex items-center justify-center mb-6">
                  <Icon className="w-6 h-6 text-white" />
                </div>
                <h3 className="text-xl font-semibold text-gray-900 mb-3">
                  {feature.title}
                </h3>
                <p className="text-gray-600 leading-relaxed">
                  {feature.description}
                </p>
              </div>
            );
          })}
        </div>
      </div>
    </section>
  );
}
